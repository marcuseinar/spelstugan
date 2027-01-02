import { recallOrder, trying } from './kept';
import type { IconName } from './ui';

/** Something people will notice in the app. Small fixes don't get one. */
export interface Story {
  /** Also names its pictures, which `npm run pictures` makes. It can't change, because a device keeps the last one it saw. */
  readonly id: string;
  readonly day: string;
  readonly icon: IconName;
  /** What you can do now, not what we made. */
  readonly headline: string;
  readonly text: readonly string[];
  /** What the picture shows, for someone who can't see it. */
  readonly picture: string;
}

/** The latest first. */
export const STORIES: readonly Story[] = [
  {
    id: 'actions',
    day: '2027-01-02',
    icon: 'rewind',
    headline: 'See what every landmark did in Bygden',
    text: [
      'Tap Moves at a table in Bygden. Every turn now lists what was done in it, in order: the land of the card, and each landmark that was used. Tap one of them, and the map goes to where it happened. A dashed edge marks the place a house was moved from.',
      'A landmark leaves you for good when none of your houses stands beside it any more. The game now warns you on your turn, while you can still undo it.',
    ],
    picture: 'A part of the map in Bygden. A dashed edge marks where a house stood, and a whole one where it stands now, two steps away. Under it is that turn in the list of moves: forest, paddock and farm, and paddock is chosen.',
  },
  {
    id: 'tips',
    day: '2027-01-01',
    icon: 'settings',
    headline: 'Play without tips once you know a game',
    text: [
      'Tågluff and Bygden tell you in words what you can do on your turn. When you know that, tap the three dots by the board, choose Settings and turn off Tips. Your friends keep theirs.',
      'In Bygden your card now stays in its corner while it is your turn. Beside it are the houses you still have to build on that land.',
    ],
    picture: 'A switch called Tips that is off, and under it the lower edge of a table in Bygden. In the corner lie three houses and a card with grass.',
  },
  {
    id: 'village',
    day: '2026-12-30',
    icon: 'house',
    headline: 'Fill the countryside with houses',
    text: [
      'Bygden is a new game for two to four. Your card says on which land you build three houses, and they have to stand beside your own if they can. Build beside the tower, the tavern or the harbour, and it helps you every turn after that.',
      'On your turn you tap the map. Orange is where your card lets you build, and gold is what your landmarks can do: build one more house, or move one of yours. When there is a choice, a ring opens around the place and asks.',
      'The map is a new one every time, and so are the three goals that give points. Pull down the points above the map to see them. Tap New table and choose Bygden to start.',
    ],
    picture: 'The same table twice: the whole map while a friend plays, and closer on your turn. There you have tapped a place, and in circles around it are a house, a farm and a tavern, to choose what you build with. Each friend has their points and houses above the map.',
  },
  {
    id: 'attached',
    day: '2026-12-30',
    icon: 'comment',
    headline: 'What you write stays with the board you see',
    text: [
      'Every message at a table now belongs to the move on your board when you began to write. Tap the message later, and the board goes back there.',
      'If your friend plays while you write, a tag in the text field says which move your message is about. Tap the tag to switch it off, and the message goes with the latest move instead.',
    ],
    picture: 'A line that says it is your turn again, and under it a message you began before that, with a tag that names your own last move.',
  },
  {
    id: 'rematch',
    day: '2026-12-29',
    icon: 'again',
    headline: 'Play a rematch at the same table',
    text: [
      'When a game is over, tap Rematch. As soon as everyone who played has said yes, the next one begins at the same table, with all of the chat still there. Someone else goes first.',
      'Switch on Auto rematch in the menu by the board, and you ask for one every time a game ends there. If your friend has it on too, the next game begins at once.',
      'The game before is a tap away in the chat, and under Finished tables.',
    ],
    picture: 'A line that says you won and Anna wants a rematch, with a button to say yes. Below it is Auto rematch from the menu, ticked.',
  },
  {
    id: 'divider',
    day: '2026-12-28',
    icon: 'pull',
    headline: 'Choose how much chat you see',
    text: [
      'At a table on your phone, there is a small handle between the board and the chat. Pull it up to read more, or down for a larger board. The last message stays in sight.',
      'Each game remembers where you left it. On an iPhone Duo, so does each way you hold the phone.',
    ],
    picture: 'The same table twice. On one phone the chess board is as wide as the screen and there is one message under it. On the other a finger has pulled the chat up, and there are four.',
  },
  {
    id: 'book',
    day: '2026-12-28',
    icon: 'rules',
    headline: 'Open your iPhone Duo like a book',
    text: [
      'Tap your own letter at the bottom left and switch on Two pages. At a table, the game then gets one half of the open phone and its chat the other, with a larger board and nothing to press on the fold.',
      'Turn the phone a quarter, and the chat is above the game. Fold it halfway like that, and it stands by itself with the game flat on the table.',
    ],
    picture: 'An open phone with a chess board on the left and its chat on the right, and the same phone turned a quarter, with the chat above a mountain with climbers.',
  },
  {
    id: 'travelling',
    day: '2026-12-27',
    icon: 'train',
    headline: 'Travel the world by train',
    text: [
      "Tågluff is a new game for two to four. Collect cards, lay train tracks between the cities, and link the ones on your trips. The points of a trip you don't make are lost.",
      'It is our first game with secrets. Your cards and trips only show on your own phone, and those who watch see nobody\'s. When the game is over, everything opens.',
      'Tap New table and choose Tågluff.',
    ],
    picture: 'A map of the world with train tracks in three colours, and under it the cards in your hand and your two trips, one of them done.',
  },
  {
    id: 'clock',
    day: '2026-12-27',
    icon: 'clock',
    headline: 'Give a game a time limit',
    text: [
      "Under New table you can choose a day, three days or a week for each turn, or a clock for the whole game when you play right away. A clock gives a bonus after every turn, or nothing at all if you make it strict. If you choose nothing, the game waits for as long as it takes.",
      "You get a reminder before a long turn runs out. When a friend's time is up, you choose what happens: give more time or take the win. Only a strict clock ends a game by itself.",
    ],
    picture: 'Two clocks beside each other, yours with a bonus of 5 seconds that just came, and under them the clocks you can choose from.',
  },
  {
    id: 'landing',
    day: '2026-12-27',
    icon: 'sound',
    headline: 'Hear a chess piece land',
    text: [
      'When you or your friend moves while you have the game open, the piece lands with a low thump. So do the moves you only try.',
      'Your podcast plays on, and when your iPhone is silent, so is the game. To turn it off, tap your own letter at the bottom left and switch off Sound.',
    ],
    picture: 'The word Sound with a switch that is on.',
  },
  {
    id: 'plan',
    day: '2026-12-27',
    icon: 'branch',
    headline: 'Try chess moves before you play them',
    text: [
      "While you wait for a friend, tap any piece and move for both sides. Nothing is played, and only you see it. Your plan is kept for as long as the game goes the way you thought. When it's your turn, Try moves is under the three dots.",
      'Show friends puts your moves in the chat, and one tap plays them on the board. Good for a "what if" when the game is over.',
    ],
    picture: 'A chess board in a dashed frame, and under it four moves that were only tried, with a button to show them to friends.',
  },
  {
    id: 'picture',
    day: '2026-12-27',
    icon: 'person',
    headline: 'Show your friends a picture of you',
    text: [
      'Tap your own letter at the bottom left and choose a picture. Drag it and pinch until it looks right. It shows in all your groups, in the chat and in Toppstugan too.',
      'Only friends in your groups see it. It is made small on your phone first, and you can change it or take it away whenever you like.',
    ],
    picture: 'A photo of a cat in a frame with round corners, and under it four friends: two with a picture and two with a letter.',
  },
  {
    id: 'settings',
    day: '2026-12-27',
    icon: 'settings',
    headline: 'Make each game look and act your way',
    text: [
      'Tap the three dots under a board and then Settings. Chess has four boards and two sets of pieces, and can ask before you make a move. Toppstugan has summer, autumn, winter and evening, and dice that go slower or faster.',
      'Only you see what you choose. It holds for every table of that game on this device.',
    ],
    picture: 'A chess board in wood with bold pieces, and beside it the mountain in the evening, with light in the cabin.',
  },
  {
    id: 'rules',
    day: '2026-12-27',
    icon: 'rules',
    headline: 'Learn a game while you look at the board',
    text: [
      'Tap the three dots under a board and then How to play. The rules are short, and a small board plays the one you tap.',
      'In chess you can tap a piece to see where it may go. Give up is under the same three dots now.',
    ],
    picture: 'A queen on a chess board with dots where she can go, and under it six buttons, one for each piece.',
  },
  {
    id: 'captured',
    day: '2026-12-27',
    icon: 'pawn',
    headline: 'See who has taken what in chess',
    text: [
      'The pieces you have taken lie under the board to the left, and the ones your friend has taken to the right. Step back in the game, and they go back too.',
      'The small number shows who is ahead. A pawn counts for 1, a knight or a bishop for 3, a rook for 5 and a queen for 9.',
    ],
    picture: 'The lower half of a chess board. Under it lie a pawn and a knight with the number 2 to the left, and two pawns to the right.',
  },
  {
    id: 'look',
    day: '2026-12-27',
    icon: 'moon',
    headline: 'Choose light or dark',
    text: [
      'Tap your own letter at the bottom left, and choose Light or Dark under Look. System follows what your phone or computer is set to, as before.',
      'The choice is only for the device you make it on.',
    ],
    picture: 'The word Look above three choices: System, Light and Dark.',
  },
  {
    id: 'pieces',
    day: '2026-12-27',
    icon: 'pawn',
    headline: 'Play chess with prettier pieces',
    text: [
      'Chess now has the pieces you may know from Wikipedia and Lichess. They were drawn by Colin M.L. Burnett, who lets anyone use them.',
      'The board has letters and numbers along its edges too, so e4 is easy to find.',
    ],
    picture: 'A chess board in the middle of a game, with the new black and white pieces, and letters and numbers along its edges.',
  },
  {
    id: 'falling',
    day: '2026-12-27',
    icon: 'rewind',
    headline: 'See the climb, and every fall',
    text: [
      'Toppstugan has a real mountain now. The dice roll, climbers pull themselves up step by step, and when no trail fits they fall until the rope catches them.',
      'Were you away? Open the game and your board shows what your friends did since you last looked. Tap Skip if you are in a hurry.',
    ],
    picture: 'Three climbers falling off a snowy mountain, above four dice that show one, one, two and one.',
  },
  {
    id: 'climbing',
    day: '2026-12-27',
    icon: 'mountain',
    headline: 'Race your friends up a mountain',
    text: [
      'Toppstugan is a new game for two to four. Roll four dice, pair them up, and climb the trails with those numbers. Then roll again, for as long as you dare.',
      'If no trail fits the dice, you fall back to your last anchor. So anchor your rope in time. The first to three summits wins.',
      'Tap New table and choose Toppstugan.',
    ],
    picture: 'A mountain with eleven numbered trails, ropes in three colours on their way up, and two ways to pair the dice.',
  },
  {
    id: 'pointing',
    day: '2026-12-27',
    icon: 'ring',
    headline: 'Point at the board, and your friends see it live',
    text: [
      'In a game, rest a finger on the board for a moment, then move it. A ring goes with it, and friends who have the game open see it too.',
      'Let go and the ring stays. Write something, and it is saved with your message. Tap the message to see it on the board again.',
    ],
    picture: 'A ring with Anna’s letter around a knight on the board, and her message: “This knight is in trouble”.',
  },
  {
    id: 'managing',
    day: '2026-12-26',
    icon: 'edit',
    headline: 'Rename your group, and pick who helps run it',
    text: [
      'If you started a group, tap its name and choose Edit group. There you can give it a new name, remove someone, and switch on who else may do that.',
      'When the one who started a group leaves, it passes to whoever has been there longest.',
    ],
    picture: 'The name of a group in a field, and its people: you as the owner, and Bo, who can manage.',
  },
  {
    id: 'messages',
    day: '2026-12-26',
    icon: 'bell',
    headline: 'Know when someone writes',
    text: [
      'Your phone or computer can tell you about new messages, even when Spelstugan is closed.',
      'To turn it on, tap your own letter at the bottom left.',
    ],
    picture: 'A locked phone with a message from Carin: “Anyone up for a game tonight?”',
  },
  {
    id: 'moves',
    day: '2026-12-26',
    icon: 'list',
    headline: 'Read a game move by move',
    text: [
      'Choose Chat, Moves or Both at the top of a game. Moves lists the whole game, and Both puts the moves between the messages.',
      'Tap a move, and the board goes back to it.',
    ],
    picture: 'The three choices, and a chat with the moves between its messages.',
  },
  {
    id: 'comments',
    day: '2026-12-26',
    icon: 'comment',
    headline: 'Comment on a move',
    text: [
      'Step back with the arrows under the board, and what you write is about the move you see. The tag in the text field names it.',
      'Tap the tag to switch it off, and your message goes with the latest move instead.',
    ],
    picture: 'A message with the tag “On Nxf7”, and an answer being written with the same tag.',
  },
  {
    id: 'rewind',
    day: '2026-12-26',
    icon: 'rewind',
    headline: 'Rewind a game',
    text: [
      'Tap a message in a game, and the board goes back to how it stood when that was written. The arrows under the board take you one move at a time.',
      "Nobody else's board changes.",
    ],
    picture: 'A board in faded colours, after an earlier move, with a button that leads back to now.',
  },
  {
    id: 'turns',
    day: '2026-12-26',
    icon: 'bell',
    headline: "Know when it's your turn",
    text: [
      "Your phone or computer can tell you when it's your turn, even when Spelstugan is closed. A tap opens the game.",
      'To turn it on, tap your own letter at the bottom left.',
    ],
    picture: 'A locked phone that says “Your turn against Bo”.',
  },
];

const KEPT_AS = 'last-story';
let seen = trying(() => localStorage.getItem(KEPT_AS));
if (seen === null && recallOrder().length === 0) markSeen(); // Nothing is news to someone who just arrived.

export function markSeen(): void {
  const latest = STORIES[0]!.id;
  seen = latest;
  trying(() => localStorage.setItem(KEPT_AS, latest));
}

/** How many stories came after the last one this device has seen. */
export const countNew = (): number => newerThan(seen);
export const newerThan = (id: string | null): number => (id === null ? STORIES.length : Math.max(0, STORIES.findIndex((story) => story.id === id)));
