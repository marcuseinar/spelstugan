import type { PointerEvent, RefObject } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { isCalm } from './show';

/** How long a finger rests on a board before it points, in milliseconds, and how many pixels it may slip meanwhile. */
export const [HOLD, STILL] = [300, 12];

export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** A part of the map. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where the corner of the map is in its pane, and how many pixels a step on the map takes. */
interface View extends Spot {
  readonly scale: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
  /** How wide a place is, and the largest scale there is. */
  readonly place: number;
  readonly closest: number;
}

type Touch = Pick<PointerEvent, 'clientX' | 'clientY'>;

const [NUDGE, GLIDE] = [300, 750]; // Milliseconds, for a small step and for the longest way.
const FITS = 0.65; // So much of the size of a finger is still easy to hit, when the nearest place gets the tap.
const COAST = 300; // A map you let go of while it moves keeps a third of its speed after this time.
const STEADY = 20; // You can still aim at a map that is no more pixels than this from where it stood, or will stand.
const within = (least: number, value: number, most: number): number => Math.max(least, Math.min(value, most));
const apart = (one: Spot, other: Spot): number => Math.hypot(one.x - other.x, one.y - other.y);
const middleOf = (one: Spot, other: Spot): Spot => ({ x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 });
/** Where one side of the map can begin: it covers all of the room, or lies in the middle of it. */
const held = (at: number, from: number, to: number, size: number): number => (size < to - from ? (from + to - size) / 2 : within(to - size, at, from));

/**
 * A pane with a map behind it. You drag the map with one finger and come closer with two, and the camera can go somewhere by itself.
 * What lies on the map covers some of it. The pane's scroll-padding says how much, and what the camera goes to is clear of that.
 * Its scroll-margin says how large a finger is.
 */
export class Camera {
  private view: View = { x: 0, y: 0, scale: 1 };
  /** The scale the map is drawn at. While it changes size it is only stretched, which takes a phone much less work. */
  private drawn = 1;
  private room: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  /** The scale at which you can hit every place. */
  private close = 1;
  private wide = 0;
  private high = 0;
  /** What it shows, or null for the whole map. Undefined once you have moved the map yourself. */
  private goal: Box | null | undefined = null;
  private frame = 0;
  private timer = 0;
  /** From where to where it goes by itself, if it does. */
  private way: readonly [View, View] | null = null;
  /** How fast it slides on after you let go of it, in pixels a millisecond. */
  private slides: Spot | null = null;
  private readonly fingers = new Map<number, Spot>();
  private press = { x: 0, y: 0, at: 0, drags: false, speed: { x: 0, y: 0 }, last: 0 };

  constructor(private readonly pane: HTMLElement, private readonly map: SVGSVGElement, private readonly size: Size, private readonly onRest: (isClose: boolean) => void) {}

  /** Until the returned function is called. */
  watch(): () => void {
    const resized = new ResizeObserver(() => this.stay());
    this.stay();
    resized.observe(this.pane);
    this.pane.addEventListener('wheel', this.roll, { passive: false }); // React only listens in, and then the page would move too.
    return () => {
      this.stop();
      resized.disconnect();
      this.pane.removeEventListener('wheel', this.roll);
    };
  }

  /** Goes to where all of this is in sight, or the whole map, after a while. Unless you take over before that. */
  look(goal: Box | null, wait = 0): void {
    clearTimeout(this.timer);
    if (wait > 0 && !isCalm()) this.timer = window.setTimeout(() => this.look(goal), wait); // Until then it finishes what it was doing.
    else {
      this.stop();
      this.goal = goal;
      this.measure();
      this.glide(this.showing(goal));
    }
  }

  /** Stays where it is. But when the pane changes, this is what you look at. */
  keep(goal: Box): void {
    this.goal = goal;
  }

  /** Goes to where all of this is in sight, or closer to the middle of what you see when that is too much for a finger. */
  approach(goal: Box): void {
    this.measure();
    const { left, top } = this.pane.getBoundingClientRect();
    if (this.showing(goal).scale >= FITS * this.close) this.look(goal);
    else this.closer({ clientX: left + this.middle.x, clientY: top + this.middle.y });
  }

  /** Whether all of this is in sight, and large enough for a finger. */
  shows({ left, top, right, bottom }: Box): boolean {
    const { sight } = this;
    return this.fitsFinger && left >= sight.left && top >= sight.top && right <= sight.right && bottom <= sight.bottom;
  }

  /** The part of the map that is in sight, clear of what lies on it. */
  get sight(): Box {
    this.measure();
    const { room: { left, top, right, bottom }, view: { x, y, scale } } = this;
    return { left: (left - x) / scale, top: (top - y) / scale, right: (right - x) / scale, bottom: (bottom - y) / scale };
  }

  get fitsFinger(): boolean {
    return this.view.scale >= FITS * this.close;
  }

  /** How many places wide a finger is. */
  get finger(): number {
    return this.close / this.view.scale;
  }

  /** Whether it was asked for the whole map, and you haven't moved it since. */
  get showsAll(): boolean {
    return this.goal === null;
  }

  get isClose(): boolean {
    return this.view.scale > 1.1 * this.smallest;
  }

  /** Comes closer to where a finger is, and stays right under it. */
  closer({ clientX, clientY }: Touch): void {
    const { left, top } = this.pane.getBoundingClientRect();
    const at = { x: clientX - left, y: clientY - top };
    this.stop();
    this.measure();
    this.goal = undefined;
    this.glide(this.scaled(this.close, at, at));
  }

  /** Where on the map a finger is, and how far one step on the map is there. */
  spotAt({ clientX, clientY }: Touch): View {
    const { left, top } = this.pane.getBoundingClientRect();
    const { x, y, scale } = this.view;
    return { x: (clientX - left - x) / scale, y: (clientY - top - y) / scale, scale };
  }

  // ---- Fingers ------------------------------------------------------------------

  /** Whether it is there to stop a map that slides. Then it is no tap, and doesn't point at anything. */
  readonly down = ({ pointerId, clientX: x, clientY: y, button, isPrimary }: PointerEvent): boolean => {
    if (button !== 0) return false;
    const stops = this.slides !== null && apart(this.view, this.moved(this.slides, COAST)) > STEADY; // So far it still had to go.
    if (!this.way) this.stop();
    if (isPrimary) this.fingers.clear(); // The only one. We may not have heard that another went up.
    if (this.fingers.size === 0) this.press = { x, y, at: performance.now(), drags: false, speed: { x: 0, y: 0 }, last: 0 };
    if (stops || this.fingers.size > 0) this.drag(pointerId); // Two fingers never tap either.
    this.fingers.set(pointerId, { x, y });
    return stops;
  };

  /** Whether you are dragging the map. */
  readonly move = ({ pointerId, clientX: x, clientY: y }: PointerEvent): boolean => {
    const [before, now] = [this.fingers.get(pointerId), { x, y }];
    const { press } = this;
    if (!before) return false;
    if (!press.drags) {
      if (apart(press, now) < STILL) return false;
      if (performance.now() - press.at > HOLD) {
        this.fingers.delete(pointerId); // It points at something.
        return false;
      }
      this.drag(pointerId);
      this.fingers.set(pointerId, now);
      return true;
    }
    this.fingers.set(pointerId, now);
    const other = [...this.fingers].find(([id]) => id !== pointerId)?.[1];
    const { left, top } = this.pane.getBoundingClientRect();
    const [from, to] = [before, now].map((finger) => (other ? middleOf(finger, other) : finger)).map((spot) => ({ x: spot.x - left, y: spot.y - top })) as [Spot, Spot];
    const time = Math.max(1, performance.now() - press.last);
    press.speed = other ? { x: 0, y: 0 } : { x: (press.speed.x + (to.x - from.x) / time) / 2, y: (press.speed.y + (to.y - from.y) / time) / 2 }; // Two fingers take turns, so what is between them seems to jump to and fro.
    press.last += time;
    this.show(this.scaled(other ? (this.view.scale * apart(now, other)) / Math.max(1, apart(before, other)) : this.view.scale, from, to));
    return true;
  };

  /** Whether that was a tap, which takes no longer than this. */
  readonly up = ({ pointerId }: PointerEvent, most = HOLD): boolean => {
    if (!this.fingers.delete(pointerId)) return false;
    const { drags, at, speed, last } = this.press;
    if (drags && this.fingers.size === 0) this.coast(performance.now() - last < 50 ? speed : { x: 0, y: 0 });
    return !drags && !this.flies && performance.now() - at < most;
  };

  /** Nobody can aim at a map then. */
  private get flies(): boolean {
    return this.way?.every((end) => this.between(this.view, end) > STEADY) ?? false;
  }

  private drag(finger: number): void {
    this.stop();
    this.measure();
    this.goal = undefined;
    this.press.drags = true;
    this.press.last = performance.now();
    this.pane.setPointerCapture(finger); // What it landed on may go away.
  }

  /** On a trackpad two fingers slide the map, and it says that Ctrl is down when they spread. */
  private readonly roll = (event: WheelEvent): void => {
    event.preventDefault();
    this.stop();
    this.measure();
    this.goal = undefined;
    const { left, top } = this.pane.getBoundingClientRect();
    const at = { x: event.clientX - left, y: event.clientY - top };
    const { ctrlKey, deltaX, deltaY } = event;
    this.show(ctrlKey ? this.scaled(this.view.scale * Math.exp(-deltaY / 120), at, at) : this.scaled(this.view.scale, at, { x: at.x - deltaX, y: at.y - deltaY }));
    this.timer = window.setTimeout(() => this.rest(), 120);
  };

  // ---- Where it is ----------------------------------------------------------------

  private get smallest(): number {
    const { room, size } = this;
    return Math.min((room.right - room.left) / size.width, (room.bottom - room.top) / size.height);
  }

  private measure(): void {
    [this.wide, this.high] = [this.pane.clientWidth, this.pane.clientHeight];
    const { scrollPaddingLeft, scrollPaddingTop, scrollPaddingRight, scrollPaddingBottom, scrollMarginTop } = getComputedStyle(this.pane);
    const [left, top, right, bottom] = [scrollPaddingLeft, scrollPaddingTop, scrollPaddingRight, scrollPaddingBottom].map((one) => parseFloat(one) || 0) as [number, number, number, number];
    this.room = { left, top, right: this.wide - right, bottom: this.high - bottom };
    this.close = parseFloat(scrollMarginTop) / this.size.place;
  }

  /** As near to this as it can be. Every part of the map can come into the room, and nothing beyond its edges. */
  private kept({ x, y, scale }: View): View {
    const { room, size } = this;
    return { scale, x: held(x, room.left, room.right, size.width * scale), y: held(y, room.top, room.bottom, size.height * scale) };
  }

  /** What was at one place in the window is at the other, at this scale. */
  private scaled(wanted: number, from: Spot, to: Spot): View {
    const scale = within(this.smallest, wanted, Math.max(this.smallest, this.size.closest));
    const grown = scale / this.view.scale;
    return this.kept({ scale, x: to.x - (from.x - this.view.x) * grown, y: to.y - (from.y - this.view.y) * grown });
  }

  private showing(goal: Box | null): View {
    const { room, smallest, close, size } = this;
    const { left, top, right, bottom } = goal ?? { left: 0, top: 0, right: size.width, bottom: size.height };
    const fits = Math.min((room.right - room.left) / (right - left), (room.bottom - room.top) / (bottom - top));
    const scale = fits < FITS * close ? smallest : Math.min(fits, Math.max(smallest, close)); // When that would make it too small to hit, you had better see the whole map.
    return this.kept({ scale, x: this.middle.x - ((left + right) * scale) / 2, y: this.middle.y - ((top + bottom) * scale) / 2 });
  }

  /** The pane may have another size, or other things on it: what you looked at stays in the middle of the room that is left. */
  stay(): void {
    const [before, middle, wide, high] = [this.room, this.middle, this.wide, this.high];
    this.measure();
    const { room, goal, view } = this;
    if (this.wide === 0 || (['left', 'top', 'right', 'bottom'] as const).every((side) => room[side] === before[side])) return;
    const to = goal === undefined ? this.scaled((this.way?.[1] ?? view).scale, middle, this.middle) : this.showing(goal);
    cancelAnimationFrame(this.frame); // If it is waiting to go somewhere, it still does that later.
    if (wide === this.wide && high === this.high) return this.glide(to);
    this.view = to;
    this.rest();
  }

  private get middle(): Spot {
    const { left, top, right, bottom } = this.room;
    return { x: (left + right) / 2, y: (top + bottom) / 2 };
  }

  // ---- How it gets there -------------------------------------------------------------

  /** No part of the map moves more pixels than this from the one to the other. */
  private between(one: View, other: View): number {
    return apart(one, other) + Math.abs(one.scale - other.scale) * this.size.width;
  }

  private glide(to: View): void {
    const [from, began] = [this.view, performance.now()];
    const far = this.between(from, to);
    if (isCalm() || far < 1) {
      this.show(to);
      return this.rest();
    }
    this.way = [from, to];
    const step = (now: number): void => {
      const part = within(0, (now - began) / Math.min(GLIDE, NUDGE + far), 1);
      const share = part < 0.5 ? 4 * part ** 3 : 1 - 4 * (1 - part) ** 3;
      const scale = from.scale * (to.scale / from.scale) ** share;
      const way = Math.abs(to.scale - from.scale) < 0.01 ? share : (scale - from.scale) / (to.scale - from.scale); // Straight towards it.
      this.show({ scale, x: from.x + (to.x - from.x) * way, y: from.y + (to.y - from.y) * way });
      if (part < 1) this.frame = requestAnimationFrame(step);
      else this.rest();
    };
    this.frame = requestAnimationFrame(step);
  }

  /** Where it is after so many milliseconds at this speed. */
  private moved({ x, y }: Spot, time: number): View {
    return this.kept({ ...this.view, x: this.view.x + x * time, y: this.view.y + y * time });
  }

  private coast(speed: Spot): void {
    let last = performance.now();
    const step = (now: number): void => {
      const { x, y } = this.slides!;
      const time = Math.max(0, now - last);
      last = now;
      this.show(this.moved({ x, y }, time));
      const left = Math.exp(-time / COAST);
      this.slides = { x: x * left, y: y * left };
      if (Math.hypot(x, y) * left > 0.03) this.frame = requestAnimationFrame(step);
      else this.rest();
    };
    this.slides = speed;
    if (isCalm()) this.rest();
    else step(last);
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    [this.way, this.slides] = [null, null];
  }

  /** It stands still: now the map is drawn sharply, at the size it has. */
  private rest(): void {
    const { size, view: { x, y, scale } } = this;
    [this.way, this.slides] = [null, null];
    this.drawn = scale;
    Object.assign(this.map.style, { width: `${size.width * scale}px`, height: `${size.height * scale}px` });
    this.show({ scale, x: Math.round(x), y: Math.round(y) });
    this.onRest(this.isClose);
  }

  private show(view: View): void {
    this.view = view;
    this.map.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale / this.drawn})`;
    this.pane.dispatchEvent(new Event('moved', { bubbles: true })); // For what is marked on the map, but not drawn in it.
  }
}

/** A camera for this map, and whether you see it from nearby. You hear of that again whenever the map has come to rest, so then you can also ask the camera what is in sight. */
export function useCamera(pane: RefObject<HTMLElement | null>, map: RefObject<SVGSVGElement | null>, size: Size): [RefObject<Camera | null>, { readonly isClose: boolean }] {
  const camera = useRef<Camera>(null);
  const [seen, setSeen] = useState({ isClose: false });
  useLayoutEffect(() => {
    camera.current = new Camera(pane.current!, map.current!, size, (isClose) => setSeen({ isClose }));
    return camera.current.watch();
  }, []);
  return [camera, seen];
}
