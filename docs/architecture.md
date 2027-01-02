# How Spelstugan is built

For whoever works on it by hand: how the parts fit together, and where to change what. Why a single line is the way it is, the code says itself. [Adding a game](add-a-game.md) has a page of its own.

[Working on it](#working-on-it) · [Where to change what](#where-to-change-what) · [The parts](#the-parts) · [A move](#a-move-from-a-tap-to-every-board) · [Messages](#messages) · [The live connection](#the-live-connection) · [What is stored](#what-is-stored) · [Signing in](#signing-in) · [Around a game](#around-a-game) · [Notifications and trouble](#notifications-and-trouble) · [Adding to what app and server say](#adding-to-what-app-and-server-say) · [The screens](#the-screens) · [Tests](#tests) · [Delivery](#delivery) · [Switching technology](#switching-technology) · [What the design takes for granted](#what-the-design-takes-for-granted)

## In short

- **A web app** in TypeScript and React. Friends open a link, and can save it on their Home Screen.
- **A small server** at Cloudflare. Every group of friends has an object of its own there, with its own database. Groups share nothing.
- **A game is a list of moves.** Playing them again gives the board at any moment. Looking back, comments on a move and trying moves all rest on that.
- **The rules are the same code** on the phone and on the server. The server decides.
- **Everyone hears of everything at once**, over a connection that stays open for as long as the app does.

```mermaid
flowchart TB
  subgraph phone [A phone]
    app[The app] --- kept[(What it keeps)]
  end
  subgraph cloudflare [Cloudflare]
    files[Files from dist]
    worker[Worker: index.ts]
    group[(A group: group.ts)]
    others[(Other groups)]
  end
  push[Apple, Google or Mozilla]
  app -->|page, script, pictures| files
  app <==>|live: moves and messages| worker
  app -->|join, notify me, my picture| worker
  worker --- group
  worker --- others
  group -->|notifications| push --> phone
```

## Working on it

You need git, Node 22 and Chrome.

```sh
npm install
npm run dev
```

The app is then at <http://localhost:8787>. What you change in `src/server` works a moment later. The screens are only built at the start, so let this run beside it, and load the page again after a change:

```sh
npx vite build --watch --emptyOutDir false
```

To have someone to play with, open the invite link in a private window. Or run the test app, where Anna and Bo are in every group and answer by themselves:

```sh
npx vite build
npx wrangler dev src/server/test-app.ts --var JURISDICTION:
```

Safari only stays signed in over https: `npm run dev -- --local-protocol https`. Your own groups are in `.wrangler/state`. Delete that folder to begin anew.

| Command | What it does |
|---|---|
| `npm run check` | Types, tests and build. |
| `npx vitest src/shared/rails.test.ts` | One file of tests, again after every change. |
| `npm run play` | Pretend friends play every game in Chrome. Stop `npm run dev` first: both use the same address. |
| `npm run play -- -g "gets lost"` | Only the browser tests with that in their name. |

Neither `dev` nor `build` looks at the types. Your editor does, and `npm run typecheck`.

## Where to change what

| To change | Look in |
|---|---|
| Words on a screen | Search `src/web` for them |
| A rule of a game | Its file in `src/shared`, and the test beside it |
| How a board looks | [The games](#the-games), and its heading in `src/web/style.css` |
| A colour | The top of `src/web/style.css` |
| How to play, and the lessons on a board | `src/web/lessons.ts` |
| A setting for a game | `src/web/settings.ts`, and `CHOICES` in `src/web/SettingsDialog.tsx` |
| How long a move may take | `TIMES` in `src/shared/time.ts` |
| How much there can be of something | `LIMITS` in `src/shared/protocol.ts` |
| How much one person may ask for in a day | `SHARE` in `src/server/meter.ts` |
| What a notification says | `callToMove`, `tellResult` and `passOn` in `src/server/group.ts` |
| Who may do what | `allows` in `src/server/group.ts` |
| What's new | `src/web/news.ts`. `tools/pictures.mjs` takes the pictures |
| What happens on GitHub | `.github/workflows/deliver.yml` |

## The parts

| Folder | |
|---|---|
| `src/shared` | The rules, the clocks, and what app and server say to each other |
| `src/server` | The server |
| `src/web` | The app |
| `public` | Served as it is: icons, headers, service worker, pictures for What's new, and the licences of pictures and sounds |
| `test` | Tests in a real browser, and one that visits a deployed copy |
| `tools` | Pretend friends, pictures for What's new, the key for notifications |
| `dist` | What is built, with the licences of all packages in it. Not in git |

To get to know the code, read these first: `src/shared/game.ts`, `src/shared/protocol.ts`, `handle` in `src/server/group.ts`, `src/web/state.ts` and `src/web/Board.tsx`. The rest hangs on them.

Two borders keep the parts easy to change:

- **`src/web` and `src/server` don't know of each other.** Both use `src/shared`, which uses neither, and nothing that only a browser or a server has.
- **What is there for every game never asks which game it is.** The rules answer through `Rules` in `src/shared/game.ts`, and the looks through `Look` in `src/web/Board.tsx`. Three places still ask by name: `HowTo.tsx`, `lessons.ts` and `sound.ts`.

### The server

In `src/server`. Only addresses under `/api/` come here. Everything else is a file from `dist`, and where there is none, the page itself (`wrangler.jsonc`).

| File | |
|---|---|
| `index.ts` | The Worker: the addresses under `/api/groups`, the cookies, and the way to the right group |
| `group.ts` | `Group`: the people, chat, games, clocks, connections and database of one group |
| `input.ts` | Makes a `Command` of what a phone sent, or nothing if it isn't one |
| `push.ts` | Sends notifications |
| `trouble.ts` | Passes on what went wrong |
| `meter.ts` | Counts what each person makes a group read and write, and knows whether they have any of it left today |
| `groups.ts`, `secrets.ts` | Finds a group by its id. Makes codes and hashes |
| `test-app.ts` | The test app, with Anna and Bo |

In a group nothing else can happen between one `await` and the next, so nothing there needs a lock.

### The app

In `src/web`.

| | Files |
|---|---|
| Start | `main.tsx`, `App.tsx`, `route.ts` (the addresses), `entry.tsx` (a first visit, joining), `home.tsx` (the Home Screen) |
| Screens | `MainScreen.tsx` puts them together: `Street.tsx`, `ForYou.tsx`, `GroupHome.tsx`, `ChannelView.tsx` |
| Dialogs and menus | `OpenDialog.tsx`, `dialogs.tsx`, `EditGroup.tsx`, `Picture.tsx`, `TellMe.tsx`, `WhatsNew.tsx`, `MessageMenu.tsx` |
| Around any game | `GamePanel.tsx` and `Board.tsx`, `show.ts` (plays what happened), `Pointing.tsx`, `Moves.tsx`, `log.ts`, `Trying.tsx`, `line.ts`, `HowTo.tsx`, `lessons.ts`, `SettingsDialog.tsx`, `settings.ts`, `Clock.tsx`, `Divider.tsx` |
| For any game, used by one so far | `Drawer.tsx`, `camera.ts` |
| Data | `live.ts` (one group's connection), `groups.ts` (all of them), `state.ts`, `kept.ts` (on the phone), `api.ts` |
| The phone itself | `device.ts`, `screen.ts`, `swipe.ts`, `sound.ts`, `look.ts` (light or dark), `telling.ts` (notifications) |
| When it breaks | `Safely.tsx`, `report.ts` |
| Drawn | `style.css`, `ui.tsx` (buttons, dialogs), `art.tsx` (houses, faces), `fluent.tsx` (emoji) |

### The games

| Game | Rules in `src/shared` | Looks in `src/web` |
|---|---|---|
| Chess, `chess` | `chess.ts` | `ChessBoard.tsx`, `pieces.tsx` |
| Toppstugan, `climb` | `climb.ts` | `Mountain.tsx`, `Scenery.tsx`, `Dice.tsx`, `motion.ts` |
| Tågluff, `rails` | `rails.ts`, `world.ts` | `World.tsx`, `Cards.tsx`, `places.ts`, `land.svg` |
| Bygden, `village` | `village.ts`, `land.ts` | `Village.tsx`, `Helpers.tsx`, `signs.tsx`, `painted.ts` |

## A move, from a tap to every board

```mermaid
%%{init: {'sequence': {'actorMargin': 10, 'width': 120}}}%%
sequenceDiagram
  participant A as Anna's phone
  participant G as The group
  participant B as Bo's phone
  A->>A: the board calls onMove
  A->>G: move, with its channel and ply
  G->>G: is it allowed? play, clock, save
  G-->>A: the game, as Anna may see it
  G-->>B: the game, as Bo may see it
  G--)B: a notification, if Bo isn't looking
  B->>B: the board plays what happened
```

1. The board calls `onMove` with a move in the game's own words: `e4`, or `lay 12`. `GamePanel` may ask you first, and then calls `live.move`.
2. `live.ts` keeps the move in `state.moving` and sends it. **`ply` is how many moves came before it.** A move that has been played, or comes too late, is left alone. So the phone can send it again until it hears how the game goes on.
3. In `group.ts` it goes through `parseCommand`, `allows` and `handle` to `playFor`. That asks `play` in `game.ts`, which asks the game's own `Rules.play`: null means no.
4. `tick` moves the clocks. `save` stores the game and sends it to every phone.
5. `callToMove` or `finish` tells those who aren't looking.
6. On each phone `reduce` in `state.ts` takes it in, React draws, and `useShow` in `show.ts` plays what the board hasn't shown yet.

What is stored can say more than what was sent. Where chance had a part, that comes after a slash: `37/3 1` is a track, and the cards that came up.

A chess move shows at once. Its rules give the same answer on the phone, which they say by having `tryOut`. In other games only the server knows what comes of a move.

## Messages

A channel is a chat. If it has a row in `games` too, it is a table.

- The phone gives every message a `nonce`, and the database takes each one only once. So this too can be sent again.
- At a table a message remembers its `ply`. It can also be `about` an earlier moment, mark a `spot` on that board, and carry a `line` of moves that nobody played.
- `history` fetches 50 at a time. `typing` and `point` are passed on and never stored.

## The live connection

`LiveGroup` in `live.ts` looks after one group, and `groups.ts` keeps all your groups connected.

- When it connects, the group sends `welcome`, with everything but the messages. After that it only sends what changes.
- Every 25 seconds the phone asks for a sign of life. If none comes within 6 seconds it connects again, and then `catchUp` sends what may have been lost.
- **A group sleeps when nothing happens, with its connections open.** Cloudflare answers those signs of life for it. What is in its memory is gone then, so all that matters is in the database, and who sits at which connection is kept on the connection (`Seat`).
- `CLOSED` in `protocol.ts` has the reasons for ending a connection for good. After anything else the phone tries again. That is also what it does when someone has used up their share of a day: it gets in again after midnight, UTC.
- **Raise `VERSION` in `protocol.ts` when an app that is still open couldn't follow what the server now says.** It then loads the new one by itself.

## What is stored

### In the database of a group

| Table | |
|---|---|
| `about` | The group's name and its invite code |
| `members` | All who ever joined. Whoever leaves loses their name, not their number |
| `logins`, `device_codes` | The ways in, only as hashes |
| `channels` | Chats, and tables, which have no name |
| `games` | The game at each table: a `Game` from `game.ts`, as JSON |
| `messages`, `reactions`, `reads` | The chat, and how far everyone has read |
| `devices` | Where notifications go, and what about |
| `pictures` | What people look like |

A few single values are kept by name beside them: `schema`, `rang`, `heard`, `used` and `trouble:…`.

**To change the database, add to the end of `MIGRATIONS` in `group.ts`.** Each group catches up when it next wakes. Never edit one that has shipped. Only add, and give a new column a default or let it be empty: after an undone delivery the version before has to live with it. `upgrade.test.ts` tries both.

**Before you change a `Game` or its rules, think of the old ones.** They stay as they were written, and are played again by the rules of today. So a new field has to be optional, and a new way to write a move has to live beside the old one. A game that this version can't follow (`makesSense`) becomes "A table on hold" until one can.

### On the phone

`kept.ts` keeps the latest of every group, so that the app opens at once and also without a network. It keeps drafts and plans too, and what each board has shown. Raise its own `VERSION` when the shape changes. `settings.ts`, `look.ts`, `sound.ts`, `telling.ts`, `news.ts`, `report.ts` and `Moves.tsx` keep a choice of their own each. The app works without any of it.

## Signing in

There are no accounts. You are a member of a group, on a device.

- **The invite link** `/j/<group>#<code>` is the same for everyone until someone replaces it. Joining gives the browser a login, in a cookie for that group which no script can read. The group only keeps its hash.
- **Another device** gets a link, `/d/<group>#<code>`, that works once within ten minutes. An app on an iPhone's Home Screen starts without any login, so its address carries such a code for each group, good for a day.
- Codes sit after the `#` where they can, because browsers never send that part.
- Everything that changes something has to come from our own pages (`origin` in `index.ts`).
- The owner is whoever has been there longest, and can let others manage the group.
- Leaving deletes your name, picture, logins and devices. With the last login, all of the group is deleted.

## Around a game

- **Hidden cards.** `Rules.seenBy` gives the game as one member may see it. All that goes to a phone passes `send` in `group.ts`, which uses it. When a game is over, everyone sees everything.
- **Chance.** `Rules.deal` and `Rules.play` are handed a `roll`, so a test can decide what comes up.
- **Dice.** Throwing them is no move yet: `dice` says what lies on the table until the player uses them.
- **Clocks.** `time.ts` works out who has what left. A group has one alarm, which `setClock` sets for whatever comes first. On a strict clock, whoever runs out is out. Otherwise the others choose what happens.
- **Rematch.** The table plays on in its channel. The game that is over moves to a channel of its own, and its messages can be read in both (`past`).
- **Playing what happened.** A game with `motion` in its `Look` says what comes next on the board, and how long it takes: a `Beat`. That is how you see the turns you missed. Only Toppstugan has it. Tågluff and Bygden mark what is new instead (`newMoves` in `World.tsx`).
- **Pointing.** A board gives each place a `data-place`, with a name that friends can read. That is all it has to do.
- **Trying moves.** For a game with `tryOut`, where chance has no part.

## Notifications and trouble

`tell` in `group.ts` sends a notification to the devices that asked for it, unless their owner is looking at the app. New iPhones show it by themselves, and other browsers through `public/sw.js`. `PUSH_KEYS` signs it. Without that secret there are none.

We keep no logs, because they would be about people. Instead a failure comes as a chat message, from a phone (`Safely.tsx`, `report.ts`) or from the server (`reportOurs`), in the one group that the secret `REPORTS` names. It holds the error, the version and the kind of device, and nothing about who or which game. Open `/oops` to try it. A place such as `26:227680` in it is a line and column of the built script: build that version with `npx vite build --sourcemap` to find it in ours. The same group is warned when someone has used up their share of a day (`warn`).

## Adding to what app and server say

1. Add it to `Command` (from a phone) or `GroupEvent` (to the phones) in `src/shared/protocol.ts`.
2. Let it through in `parseCommand` in `src/server/input.ts`, and check every part: anything can arrive there.
3. Act on it in `handle` in `src/server/group.ts`, and say who may in `allows`. Answer with `broadcast` or `send`.
4. Say what it changes in `reduce` in `src/web/state.ts`.
5. Write a test in `src/server/group.test.ts`. The compiler doesn't tell you if you forget one of these places.
6. An app that is still open leaves alone what it doesn't know. If that isn't enough, raise `VERSION`.

## The screens

- **State goes down, events go up.** There is no state library: `LiveGroup` and `MyGroups` hold the state, and `useMyGroups` hands it to React.
- **`Safely` stands around what can break**, such as a board, so that the rest stays on the screen.
- **How much fits** is in `device.ts`: one thing at a time on a phone, a list beside it from 640 pixels, and beside a game too from 1100. An open iPhone Duo can show a game and its chat as two pages (`screen.ts`).
- **`style.css` is one file under headings:** what all of the app uses first, then each game, then what changes with the size of the screen. Each colour is a variable that has one value for light and one for dark. `--turn` only ever means that it is your turn.
- **Old phones:** some iPhones stop at iOS 16. The compiler refuses newer parts of JavaScript in `src/web`, and the build rewrites newer CSS.
- **Workarounds** for faults in browsers start with `Workaround:` and say what would be better. `git grep Workaround:` lists them.

## Tests

| What | Where |
|---|---|
| Rules and clocks | `src/shared/*.test.ts` |
| The server, as a phone meets it | `src/server/*.test.ts`, in the runtime that Cloudflare uses. `annasGroup` and `Phone` in `testing.ts` do most of the work, and `chanceGives` decides what chance gives |
| The app's data, without a browser | `src/web/*.test.ts` |
| The screens | `test/*.spec.ts`, in a browser the size of an iPhone: `play` plays every game, `fold` changes size and keyboard, `taps` taps oddly, `page` misses its files |
| A deployed copy | `test/smoke.mjs`: `BASE=https://… npm run smoke` |

`npm run play:safari` does the same as `play` in the engine of Safari. Fetch that first, with `npx playwright install webkit`.

## Delivery

`CLAUDE.md` says how a change reaches the friends. This is what happens on the way, in `.github/workflows/deliver.yml`:

```mermaid
flowchart TB
  branch[Your branch] --> pr[Pull request]
  pr --> test[test: types, tests, Chrome]
  pr --> safari[safari]
  test --> app[test-app: a copy with its own groups]
  app -->|you try it, and merge| main
  safari --> main
  main --> again[test and safari once more]
  again --> live[deliver: live, and visited by smoke]
```

Merging only `.md` files delivers nothing.

**To undo a delivery**, press Revert on its pull request, and merge the new one. In a hurry, pick an earlier version under Deployments of the Worker in Cloudflare's dashboard, or run `npx wrangler rollback`. That is quicker, but `main` still has the change, so revert it there too.

These secrets are not in the code:

- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, in GitHub, let it deliver.
- `LANDSCAPES`, in GitHub, holds the maps of Bygden, and is handed to the Worker. Without it the game uses our own, in `land.ts`.
- `PUSH_KEYS`, in the Worker, signs notifications. The first delivery made it. A new one silences every device.
- `REPORTS`, in the Worker, names the group that hears what goes wrong.

## Switching technology

What it takes to leave each of them:

- **Cloudflare** is in `group.ts`, `index.ts`, `groups.ts`, `meter.ts`, `wrangler.jsonc` and `deliver.yml`. The program that runs it, `workerd`, is open source. Without that too, a group needs ordinary SQLite, a few single values, one alarm, WebSockets that can carry a note, and one thing done at a time.
- **React** is in the `.tsx` files, and in some `.ts` files as hooks. Without it: new screens. The rules, `live.ts`, `state.ts` and `kept.ts` don't know of it.
- **Base UI** draws three menus, in `GroupHome.tsx`, `GamePanel.tsx` and `MessageMenu.tsx`.
- **chess.js** knows the rules of chess, for `chess.ts`. `ChessBoard.tsx` and `pieces.tsx` only borrow its names for things.
- **`@block65/webcrypto-web-push`** is one function, in `push.ts`.
- **`localStorage`** is in `kept.ts` and the files named [above](#on-the-phone). All of it goes through `trying`.
- **Vite, vitest and Playwright** only build and test. Each has its own config file in the root.

## What the design takes for granted

Worth knowing before you build something where it doesn't hold:

- **One player at a time has the turn** (`Rules.playerOf`). A move made at another moment is left alone.
- **Every move sends the whole game to everyone.** That suits a board game, and not what changes many times a second.
- **A person exists in one group.** Nothing knows all the groups, or that two members are the same person.
- **Every app holds every game**, whoever opens it.
- **Notifications are for browsers.** An app from a store would need another way.
