import { useEffect, useState } from 'react';
import { darkWhen, useLook } from './look';
import type { Story } from './news';
import { countNew, markSeen, STORIES } from './news';
import { Dialog, Icon } from './ui';
import { dayOf, shortly } from './words';

const LATEST = 3;

/** What you can do now that you couldn't before, in headlines. Each opens a picture and a few lines. */
export function WhatsNew({ onOpen }: { onOpen: (story: Story) => void }) {
  const [fresh] = useState(countNew);
  useEffect(markSeen, []);
  const earlier = STORIES.length - LATEST;

  const headline = (story: Story) => {
    const isNew = STORIES.indexOf(story) < fresh;
    return (
      <li key={story.id}>
        <button type="button" className={isNew ? 'conversation headline unread' : 'conversation headline'} onClick={() => onOpen(story)}>
          <span className="badge"><Icon of={story.icon} /></span>
          <strong className="grow">{story.headline}</strong>
          <span className="aside"><time dateTime={story.day}>{isNew ? 'New' : whenOf(story)}</time></span>
        </button>
      </li>
    );
  };
  return (
    <section>
      <h2>What's new</h2>
      <ul>{STORIES.slice(0, LATEST).map(headline)}</ul>
      {earlier > 0 && (
        <details>
          <summary>Earlier <span>{earlier}</span></summary>
          <ul>{STORIES.slice(LATEST).map(headline)}</ul>
        </details>
      )}
    </section>
  );
}

export function StoryDialog({ story: { id, headline, text, picture }, onClose }: { story: Story; onClose: () => void }) {
  const look = useLook();
  return (
    <Dialog title={headline} onClose={onClose}>
      <picture>
        <source media={darkWhen(look)} srcSet={`/news/${id}-dark.webp`} />
        <img className="picture" src={`/news/${id}.webp`} alt={picture} width={1200} height={750} />
      </picture>
      {text.map((line) => <p key={line}>{line}</p>)}
    </Dialog>
  );
}

function whenOf({ day }: Story): string {
  const at = new Date(`${day}T12:00`).getTime();
  const long = dayOf(at);
  return long === 'Today' ? long : shortly(at);
}
