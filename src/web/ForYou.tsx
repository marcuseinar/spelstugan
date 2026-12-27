import { useState } from 'react';
import { listOf } from '../shared/words';
import { Cottage, Face, SmallCottage } from './art';
import { MiniBoard } from './Board';
import { LeftInList } from './Clock';
import { NewGameDialog } from './dialogs';
import { Conversation, latestIn } from './GroupHome';
import type { MyGroup } from './groups';
import type { Story } from './news';
import { go } from './route';
import { isYourTurn, latestFirst, memberWith, othersHere, titleOf } from './state';
import { StoryDialog, WhatsNew } from './WhatsNew';

/** What waits for you in all your groups: games first, then what is new to read, who is around, and what is new in the app. */
export function ForYou({ groups }: { groups: readonly MyGroup[] }) {
  const [challenge, setChallenge] = useState<{ group: string; member: number } | null>(null);
  const [story, setStory] = useState<Story | null>(null);
  const all = groups.flatMap((group) => group.state.channels.map((channel) => ({ group, channel }))).sort((a, b) => latestFirst(a.channel, b.channel));
  const turns = all.filter(({ group, channel }) => isYourTurn(group.state, channel));
  const news = all.filter((one) => one.channel.unread > 0 && !turns.includes(one));
  const here = groups.flatMap((group) => othersHere(group.state).map((member) => ({ group, member })));
  const challenged = groups.find(({ live }) => live.id === challenge?.group);

  return (
    <>
      <main className="for-you">
        <h1>For you</h1>
        {turns.length + news.length === 0 && <Calm you={memberWith(groups[0]!.state, groups[0]!.state.you)?.name ?? ''} here={here.map(({ member }) => member.name ?? '')} />}
        {turns.length > 0 && (
          <section>
            <h2>{turns.length === 1 ? 'A game waits for your move' : `${turns.length} games wait for your move`}</h2>
            <ul className="gallery">
              {turns.map(({ group: { live, state }, channel }) => (
                <li key={`${live.id} ${channel.id}`}>
                  <button type="button" className="card" onClick={() => go(`/g/${live.id}/${channel.id}`)}>
                    {channel.game && <MiniBoard game={channel.game} you={state.you} />}
                    <span className="grow">
                      <strong>{titleOf(state, channel)}</strong>
                      <span className="latest">{state.name}</span>
                      <span className="your-turn">Your turn{channel.game && <LeftInList state={state} game={channel.game} />}</span>
                    </span>
                    {channel.unread > 0 && <span className="count" aria-label={`${channel.unread} unread`}>{channel.unread}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {news.length > 0 && (
          <section>
            <h2>New messages</h2>
            <ul>
              {news.map(({ group: { live, state, paint }, channel }) => (
                <li key={`${live.id} ${channel.id}`}>
                  <Conversation
                    sign={<SmallCottage paint={paint} lit={othersHere(state).length} />}
                    title={<>{titleOf(state, channel)} <span className="quiet">{state.name}</span></>}
                    detail={latestIn(state, channel)}
                    channel={channel}
                    onOpen={() => go(`/g/${live.id}/${channel.id}`)}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        {here.length > 0 && (
          <section>
            <h2>Play someone who's here</h2>
            <ul className="windows">
              {here.map(({ group: { live, state }, member }) => (
                <li key={`${live.id} ${member.id}`}>
                  <button type="button" aria-label={`Play against ${member.name} in ${state.name}`} onClick={() => setChallenge({ group: live.id, member: member.id })}>
                    <Face member={member} look="lit" size="large" />
                    <span>{member.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <WhatsNew onOpen={setStory} />
      </main>
      {challenge && challenged && <NewGameDialog live={challenged.live} state={challenged.state} against={challenge.member} onClose={() => setChallenge(null)} />}
      {story && <StoryDialog story={story} onClose={() => setStory(null)} />}
    </>
  );
}

function Calm({ you, here }: { you: string; here: readonly string[] }) {
  return (
    <section className="calm">
      <Cottage people={[you, ...here].map((name) => ({ name, here: true }))} />
      <h2>Nothing waits for you</h2>
      <p className="quiet">{here.length === 0 ? "When it's your turn in any of your groups, you'll see it here." : `${listOf(here)} ${here.length === 1 ? 'is' : 'are'} here now.`}</p>
    </section>
  );
}
