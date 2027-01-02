- Keep it small. Build the simplest thing that can be played, then play it.
- Nothing here is permanent. Change anything that gets in the way.
- No decision log, roadmap or glossary. If something is truly surprising, leave a comment in the code.
- Keep parts apart. What is there for every game never asks which game it is: `src/web/Board.tsx` knows.
- `docs/architecture.md` says how the parts fit together, and `docs/add-a-game.md` how to add a game. A change that makes them wrong mends them too.
- A fix that works around something, instead of taking its cause away, stays apart from the rest. Its comment starts with `Workaround:` and says what would be better. `git grep Workaround:` lists them, for when we look for something more elegant.
- Test the game rules. Don't chase scores elsewhere.
- What people will notice goes into What's new in the same delivery: a headline, a few lines and a picture (`src/web/news.ts`). Small fixes don't.
- Commits are authored by marcuseinar, with no AI credits.
- Every delivery ends with a playable link, on the last line of the message.

## How a change reaches the friends

`main` is live: what is merged there is with the friends about a minute later. Nothing else reaches them.

1. Work on your own branch, made from the latest `main`. Never push to `main`.
2. Open a pull request when there is something to show. You don't need to ask for that. GitHub tests it, with two pretend friends who play all the games, in Chrome and in the engine of Safari. Then it gets a test app with groups of its own, at `https://pr-<number>-spelstugan-next.marcus-einar.workers.dev`. That is the playable link until it ships. Every group there has two pretend friends, Anna and Bo, who answer by themselves.
3. Merge it only when the owner says "ship it" in the chat. The lock on `main` only asks for `test`, so see for yourself that `safari` is green too. Squash it into one commit, with a message of your own, and watch Deliver until it is live.
4. Other chats work here too. If `main` has moved, merge it into your branch and let the tests run again first.
