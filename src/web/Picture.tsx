import { useRef, useState } from 'react';
import { post } from './api';
import { Face } from './art';
import type { GroupState } from './state';
import { memberWith } from './state';
import { claimSwipes } from './swipe';
import { Dialog } from './ui';

const SIDE = 256; // Sharp on a phone in the largest place we show it, and 10 to 15 kB.
const FRAME = 236; // As wide as .frame in style.css.
const CLOSEST = 4;

/** Asks for a photo and hands it on, once we know that this browser can show it. */
export function YourPicture({ state, onPhoto }: { state: GroupState; onPhoto: (photo: HTMLImageElement) => void }) {
  const you = memberWith(state, state.you);
  const [problem, setProblem] = useState<string | null>(null);
  const open = (file: File | undefined): void => {
    if (!file) return;
    setProblem(null);
    const photo = new Image();
    photo.onload = () => onPhoto(photo);
    photo.onerror = () => setProblem("That picture can't be opened. Try another one.");
    photo.src = URL.createObjectURL(file);
  };
  const remove = async (): Promise<void> => {
    const answer = await post('/mine/picture', { picture: null });
    setProblem('problem' in answer ? answer.problem : null);
  };
  return (
    <div className="your-picture">
      <Face member={you} size="huge" />
      <div className="grow">
        <strong>Your picture</strong>
        <p className="quiet">The same in all your groups. Only friends in them see it.</p>
        <div className="picture-buttons">
          <label className="like-button go-on">
            {you?.picture ? 'Change' : 'Choose a picture'}
            <input
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={({ target }) => {
                open(target.files?.[0]);
                target.value = ''; // So that the same photo can be picked again.
              }}
            />
          </label>
          {you?.picture && <button type="button" className="small" onClick={() => void remove()}>Remove</button>}
        </div>
        {problem && <p className="problem" role="alert">{problem}</p>}
      </div>
    </div>
  );
}

/** The point of the photo in the middle of the frame, from 0 to 1 each way, and how much closer it is than it has to be. */
interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

interface Finger {
  readonly x: number;
  readonly y: number;
}

/** Moves and zooms a photo in a frame. Only what is in the frame leaves the device, small and without what the camera wrote in it. */
export function PictureDialog({ photo, onClose }: { photo: HTMLImageElement; onClose: () => void }) {
  const { naturalWidth: width, naturalHeight: height } = photo;
  const fits = FRAME / Math.min(width, height);
  const [view, setView] = useState<View>({ x: 0.5, y: 0.5, zoom: 1 });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fingers = useRef(new Map<number, Finger>());

  /** As near to this as it can be with the photo all over the frame. */
  const show = ({ x, y, zoom }: View): void => {
    const near = between(1, zoom, CLOSEST);
    const [edgeX, edgeY] = [width, height].map((side) => FRAME / 2 / (side * fits * near)) as [number, number];
    setView({ x: between(edgeX, x, 1 - edgeX), y: between(edgeY, y, 1 - edgeY), zoom: near });
  };
  const move = ({ pointerId, clientX, clientY }: React.PointerEvent): void => {
    const before = fingers.current.get(pointerId);
    if (!before) return;
    const now = { x: clientX, y: clientY };
    fingers.current.set(pointerId, now);
    const other = [...fingers.current].find(([id]) => id !== pointerId)?.[1];
    const share = other ? 0.5 : 1; // Two fingers move it together.
    const scale = fits * view.zoom;
    show({
      x: view.x - (share * (now.x - before.x)) / (width * scale),
      y: view.y - (share * (now.y - before.y)) / (height * scale),
      zoom: other ? (view.zoom * apart(now, other)) / apart(before, other) : view.zoom,
    });
  };
  const lift = ({ pointerId }: React.PointerEvent): void => void fingers.current.delete(pointerId);

  const save = async (): Promise<void> => {
    setBusy(true);
    const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
    const pen = canvas.getContext('2d')!;
    const side = FRAME / (fits * view.zoom);
    pen.fillStyle = '#fff'; // Behind a picture that you can see through.
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(photo, view.x * width - side / 2, view.y * height - side / 2, side, side, 0, 0, SIDE, SIDE);
    const answer = await post('/mine/picture', { picture: canvas.toDataURL('image/jpeg', 0.8).split(',')[1] }); // Safari can't make WebP.
    if ('ok' in answer) return onClose();
    setProblem(answer.problem);
    setBusy(false);
  };

  const [wide, high] = [width * fits * view.zoom, height * fits * view.zoom];
  return (
    <Dialog title="Move and zoom" onClose={onClose}>
      <div
        ref={claimSwipes}
        className="crop"
        onPointerDown={({ currentTarget, pointerId, clientX, clientY }) => {
          currentTarget.setPointerCapture(pointerId);
          fingers.current.set(pointerId, { x: clientX, y: clientY });
        }}
        onPointerMove={move}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        <img src={photo.src} alt="The picture you chose" draggable={false} style={{ width: wide, height: high, left: `calc(50% - ${view.x * wide}px)`, top: `calc(50% - ${view.y * high}px)` }} />
        <span className="frame" />
      </div>
      <label className="zoom">
        <span className="visually-hidden">Zoom</span>
        <i className="little" />
        <input type="range" min="1" max={CLOSEST} step="0.01" value={view.zoom} onChange={({ target }) => show({ ...view, zoom: Number(target.value) })} />
        <i className="big" />
      </label>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="button" className="primary" disabled={busy} onClick={() => void save()}>Use this picture</button>
    </Dialog>
  );
}

const between = (least: number, value: number, most: number): number => Math.min(most, Math.max(least, value));
const apart = (one: Finger, other: Finger): number => Math.max(1, Math.hypot(one.x - other.x, one.y - other.y));
