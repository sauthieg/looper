# Looper

Single-page web puzzle game: sort colored blocks by sending them around a looping conveyor belt.
Inspired by [Loop Sort](https://play.google.com/store/apps/details?id=com.Garawell.LoopSort), without the truck mechanic.

Status: **PoC, playable, in playtest, with a first campaign.** The full loop works (pick, belt, auto-sort, win/lose) with rough visuals, a set of switchable constraints and a settings panel. Not built yet: solvability guarantee, deploy. The sound has only been checked by rendering it offline (levels, no errors), never by ear. Rules may still change from playtesting. Update this file as decisions become facts.

Implementation plan: `~/.claude/plans/propose-me-an-implementation-stateless-mochi.md` (milestones 1 to 3 done).

## Game rules

Base game:

- **Containers**: a fixed set along the belt, each with a fixed capacity. All blocks start inside them, unsorted. There is no other supply of blocks. A container either has a **goal** or is **free**:
  - **Free**: takes any color while empty; otherwise only the color of its top block. It must end empty or full of a single color.
  - **With a goal**: the exact content it must end with, bottom to top. One color repeated makes a **reserved** container; several colors make a **sequence**. It only takes the next color of its goal, and only when everything it already holds is a correct start, so wrong blocks have to be dug out first.
- **Pick**: the player takes blocks out of a container from the top only: the top block, alone or with the blocks of the same color directly under it. A pick never mixes colors.
- **Belt**: a closed loop of cells. Blocks on it circulate continuously. It holds one block per cell.
- **Placing a pick**: only allowed if the belt has room for all the picked blocks. They enter the belt next to their container as one contiguous group; the conveyor holds back the blocks arriving there until the whole group is on the belt.
- **Auto-sort**: when a block passes a container that accepts its color and has room, it moves in automatically. The player never sorts by hand. A picked block ignores its own container while leaving, but can re-enter it after a lap.
- **Win**: nothing on the belt; every container with a goal holds exactly its goal, and every free container is either empty or full of a single color.
- **Lose**: belt overflow (`jammed`), i.e. no pick is possible and nothing on the belt can be sorted anywhere; or, with the lap limit, a block riding too long (`outOfLaps`).

### Optional constraints

The base game is too easy on its own, so difficulty comes from constraints that are **each switchable on their own**, to be tried and evaluated. Keep every new constraint a separate setting; never hard-wire one.

Rules (`Rules` in `src/core/types.ts`):

- `maxLaps` (on by default, 4): a block that goes around the belt that many times without being sorted loses the game ("Too many laps"). Each block on the belt shows its laps left.
- `beltLimit`: at most that many blocks on the belt, even if it has more cells. The HUD shows used/allowed.
- `hiddenRatio` (a level-shape setting, switched by `hiddenBlocks`, default share 0.3): that share of the blocks below the top ones start with their color hidden; a block shows once it is uncovered. Top blocks are never hidden. A container holding a hidden block is never complete, so it cannot win and its last place is never held back by the fill order: it has to be dug down to that block first.
- `fillOrder`: the **reserved containers** must be filled in the level's order (`Level.order` lists their indices). While one of them is still to be filled, the next in the order is the only container of any kind that may be completed: the block that would complete any other container (uncolored, reserved, or sequence) is refused and keeps riding. Once all reserved containers are filled, everything is free. Shown as: a strip of the ordered colors at the top; a pulsing band and a star on the one container to fill now, kept until it is filled; a red no-entry sign in the last free place of every other container that is one block from completion. No numbers on containers. With no reserved container the rule does nothing, so it needs `coloredRatio` above 0.
- `surpriseEvery`: every N belt steps, a filled container is emptied back onto the belt, if the belt has room.

Machine controls. Unlike the constraints these are tools given to the player; each is still its own setting. Both are free: they are not picks, and stars count picks only (charging a pick for each use was measured and made them a net loss for the automatic players).

- `reversible` (a rule): tapping inside the loop reverses the belt, as often as wanted. A block goes into the first container that takes it, so the way round matters. Laps keep counting cells travelled whichever way they go.
- `bridge` (a level-shape setting, `Level.bridge`): a bridge across the middle of the loop. Tapping it closes it, cutting the belt into two loops (`state.split`); tapping again opens it. While closed, blocks stay in their own loop, a pick needs room on its own loop (`roomAt`), and the bridge cannot be closed while picked blocks are still entering the belt (that would deadlock a loop). Opening is always allowed.

Level shape (`GeneratorParams` in `src/core/generator.ts`):

- `variedSizes`: colors get between `capacity - 1` and `capacity + 1` blocks; each color has a container of exactly its size.
- `sequences`: that many containers expect a sequence of colors, bottom to top, instead of a single color; they come **in addition to** reserved and uncolored containers. As many colors are set aside to make the sequences (so 2 or more are needed to mix colors); the other colors still fill one container each. A sequence container only takes the next color of its sequence, and only on top of a correct start, so wrong blocks have to be dug out first. Each of its places is outlined in the expected color (an empty one also shows the mark faintly); no extra icon on filled places, the outline was judged enough. The fill order only concerns the single-color containers.
- Locked containers are extra containers that give and take nothing while locked. Each hides a few blocks, taken from the open containers, whose colors only show once it opens; so every lock has to be opened to win.
- `keyLocks`: each is locked until its own key reaches it. Keys are distinct: a key and its lock share a metal color (gold, silver, copper, ...). No letters or numbers on them, which wrongly suggested an order to open them in; a key lies under the blocks of an open container, is released onto the belt when that container is emptied, and passes every lock but its own.

Rejected after playtesting, do not bring back: a reserved container taking its color on top of a wrong block buried underneath (it now needs a correct start, like a sequence); picks mixing several colors, even as an option (emptying whole containers made everything too easy); locks that open when a neighboring container is filled, one-sided or two-sided (judged a key lock in disguise); a hidden belt capacity (now only as the explicit `beltLimit`), and separate source/target containers with targets opening in sequence (reduced the game to tapping the highlighted color).

### Simulation model

The belt is a ring of cells advanced in discrete ticks (`src/core/game.ts`); the renderer interpolates between ticks.

- Where a block goes next is `cellAfter` in `rules.ts`: the neighboring cell the way the belt runs, or across the bridge when it is closed. Nothing else knows about direction or the bridge.
- Each tick: blocks standing next to an accepting container are sorted, then every block moves one cell if the next cell is free or being vacated (resolved loop by loop), then each container with leaving blocks lets one onto its cell; then the surprise dump is evaluated.
- While a container has leaving blocks, the block arriving at its cell is held, blocks behind it pile up, and the container accepts nothing.
- An item is only sorted once it has moved: one that has not travelled yet is still next to the container it just left, which is how a picked block avoids going straight back.
- Laps are counted in cells actually travelled, so time spent held back does not count. A block arriving at the end of its last lap still gets its chance to be sorted there. Keys never expire.
- A pick of N is legal when the belt capacity minus blocks on the belt and blocks still leaving is at least N.

## Screens and navigation

- **Home**: Play (continues at the first open level not won yet), Levels, Free play, sound on or off, music on or off, total stars. Behind it the machine plays by itself: a level with the lever and the bridge, played silently by the planner (`createDemonstrator`), one level after another.
- **Levels**: every stage with its levels as tiles showing the best stars. Any open level can be replayed. Levels open one after the other; a stage opens once 5 levels of the stage before are won, so a hard last level never blocks the way; a stage already played stays open when a new stage is added before it. `?unlock` opens everything.
- **In a level**: a bar above the board (menu, stage and level, picks against the target, belt load, restart). The menu pauses and offers resume, restart, levels, home.
- **End of a level**: stars and picks against the target, then next level, play again, or levels. Losing offers try again.
- **Free play**: any level, with the settings panel and its share links. The bar also shows the bot rating. This is the playtest lab; it has no stars.
- A plain address opens the home screen. `?stage=2&level=3` opens that campaign level. Any level or setting in the address (`?seed=`, `?colors=`, a share link) opens free play.
- Screens are DOM, the board is canvas. The canvas draws no text except the fill-order strip, lap counts and the `?` of hidden blocks.
- Look: a night room, glossy blocks, a belt with running treads, a deck inside the loop with the music's meter. Yellow (`SIGNAL`) is kept for what can be pressed (primary buttons, the lever's wheel, the bridge's button) and for stars.

## Free-play settings

- The settings panel (Settings button in the bar, in free play) has every knob: level shape, constraints, belt speed, level seed. "Apply and restart" saves them in `localStorage` and starts a level.
- `src/tuning.ts` holds the defaults and the list of fields the panel shows; a new setting needs an entry in both.
- The panel has two share buttons under the seed (`shareLink` in `src/ui/config.ts`). **Copy level** gives a link with the seed and every setting as URL parameters. **Copy position** adds the picks made so far and the step reached (`replay`, `at`); opening it replays them and waits, paused, in the exact same state, which works because the core is deterministic. The link's path is what matters, so it reproduces on any port. Ask for a position link when a bug report depends on what is on screen.
- URL parameters still override saved settings for a one-off (`?colors=6&fillOrder=1`); `?seed=<n>` selects a generated level, `?sample=<n>` a hand-written one from `src/core/levels/sample.ts`.
- Tap a block in a container to pick it and everything above it (toward the belt). A pick that is not allowed flashes red.
- Keys: R restart, N next level, B previous (in the campaign too, without having to win), F reverse the belt, C close or open the bridge, Space pause, +/- simulation speed, Escape menu.
- Each color has its own mark (circle, triangle, square, ...) drawn on the block; never rely on hue alone to tell blocks apart.

## Tech stack

- **TypeScript** (strict) everywhere.
- **Vite** for dev server and static build; chosen for fast iteration during the PoC.
- **Canvas 2D** rendering with a `requestAnimationFrame` loop. No game framework for now.
- **Vitest** for unit tests.
- A richer framework (e.g. Phaser, PixiJS) may be adopted later. Keep that swap cheap: see Architecture.

## Architecture

Hard separation between game logic and everything else:

- `src/core/`: pure game logic. No DOM, no canvas, no timers, no `Math.random`, no readable text; deterministic given a level and a list of picks. Read it in this order:
  - `types.ts`: the model. A `Level` is containers around a belt plus `Rules`; a `GameState` is that level being played. What rides the belt is a `Cargo`: a block or a key.
  - `rules.ts`: every question about a position, as small functions: is this container complete, what does it take, which one must be filled next, how much room is left, is the game over.
  - `game.ts`: the three things that change a game: `createGame`, `pick`, `tick`. `tick` lists its steps in order and returns the `GameEvent`s of the step (sorted, completed, unlocked, dumped), which is how drawing and sound know what happened without the core knowing about them.
  - `generator.ts`: builds a level from a seed, one named step at a time.
  - `bot.ts`, `campaign.ts`: automatic players and the campaign, built on the above.
- `src/render/`: Canvas 2D drawing and animation. Reads core state, never mutates it. `shapes.ts` holds colors and the small drawings (blocks are sprites painted once and stamped); `draw.ts` composes a frame from one function per thing on screen; `layout.ts` places everything from the viewport, including the deck inside the loop and the bridge, and says which control is under a point; `fx.ts` holds what the game knows nothing about: sparks, confetti, rings, screen shake.
- `src/input/`: Pointer Events (mouse + touch through one code path).
- `src/audio/`: Web Audio, all synthesized: nothing to download. The belt is a music loop: each simulation step is a sixteenth note (`sound.step`), the band fills in as the level gets sorted, every color is a note of a five-note scale (heard when picked, when landing, and when passing one of the two reading heads on the belt), and each stage plays in its own key. `createInstrument` works on any audio context, so it can be rendered offline to check levels.
- `src/storage/`: `localStorage` persistence (free-play settings, stars, sound on or off).
- `src/app/`: `runner.ts` is one level being played (the game, what the screen needs to show it moving, the picks made); `share.ts` makes and reads share links.
- `src/ui/`: plain DOM over the canvas. `screens.ts` is the bar above the board and the screens over it (home, level list, messages); `config.ts` is the free-play settings panel.
- `src/i18n.ts`: the texts, in each language.
- `src/main.ts`: wiring. What is being played (a campaign level or free play), the screens, input, and the frame.

Only `src/core/` should survive a move to another rendering framework untouched.

## Levels

- Procedurally generated from a **seed**; the same seed and settings always produce the same level.
- Generator (`src/core/generator.ts`): one full container of shuffled blocks per color, plus a few empty containers; some containers are reserved for a color that fills them exactly. Each lock adds a locked container on top of the open empty ones, so the belt needs a cell for every container: colors + empty + locks.
- The generator only guarantees that a winning arrangement exists on paper, so some seeds are unwinnable, more so with constraints on. Winnability and difficulty are measured afterwards by automatic players: see Difficulty.

## Difficulty

- `src/core/bot.ts` measures a level by letting automatic players play the **real game**, with exactly the rules that level comes with, so every current and future constraint is covered without extra modelling. `rate(level)` is deterministic and takes a few tens of milliseconds.
- Four players, from careless to careful: `random` (any allowed pick), `sensible` (only picks whose blocks all have somewhere to go), `greedy` (weighs where each block lands, avoids undoing finished work), and `planner`, which tries every pick on a copy of the game, lets the belt settle, and keeps the pick leading to the best position (`appraise`), avoiding positions it has already seen. They are patient: they wait for the belt to settle before each pick.
- The planner is far stronger and far more economical than the others (it wins almost every level of the early stages in a third of the picks), and slower: a few milliseconds per game, tens of milliseconds on the largest levels. A rating plays 12 games with each of the first three and 4 with the planner.
- The rating gives the wins per player, whether any of them won (`winnable`), the fewest picks among the wins, and a `difficulty` from 0 to 1 where careful players weigh more. It is shown next to the seed.
- A win proves the level is winnable. **No win does not prove it is impossible.** The planner does not see through hidden blocks: what its trial copy uncovers is hidden again before it judges the position.
- Next/previous level steps over seeds where no player won. A seed chosen explicitly in the settings is played anyway and shows "No win found".
- `rankByDifficulty` rates a batch of levels and returns the winnable ones, easiest first: the building block for progression.

## Campaign

- Difficulty rises gradually and each stage introduces **one** mechanism, earlier ones coming back a few at a time rather than all at once. A level is always rated with its own options, never with everything on.
- `src/core/campaign.ts` lists the stages as data: name, one-sentence introduction, generator settings, rules. Fourteen stages: the belt, reserved containers, lap limit, reverse (the lever), tighter belt (with a belt limit), hidden blocks, odd sizes, a mix with one empty container (lever back), lock and key, the bridge, surprise dump, sequences (bridge back), fill order, everything (lever and bridge included). A stage that introduces a control (`needs`) only keeps levels where the planner wins in fewer picks with it than without. The texts of a stage are in `src/i18n.ts`, by stage id.
- Each stage has up to 7 levels. `selectSeeds` takes 80 candidate seeds, keeps those that actually show the stage's mechanism (`fitsStage`: enough reserved containers, since the generator leaves reserving to chance), rates them with the automatic players, keeps the winnable ones, drops the hardest fifth and anything the players mostly lose (difficulty above 0.75) when enough easier ones exist, and spreads the levels from easiest to hardest; between equally easy levels the one won in fewer picks comes first.
- That takes over a minute, so the result is stored in `src/core/campaign.levels.ts`, a **generated file**: run `npm run campaign` to rebuild it after changing a stage, the generator, the rules or the automatic players. A test checks that the stored levels are still winnable and in rising order, and fails when the file is stale.
- The first level of a stage opens on a card with the stage's introduction. Winning moves to the next level; progress is saved in `localStorage`.
- **Scoring is stars by picks**, no points for speed (the lap limit is the only time pressure). Each campaign level has a target, the fewest picks in which the planner wins it over 40 games (`fewestPicks`), stored next to its seed in the generated file. `starsFor`: one star for winning, two within one and a half times the target, three for matching or beating it. The best stars per level are saved (keyed by stage name and seed, so rebuilding the level list starts those levels clean and adding a stage moves nothing; old saves keyed by stage number are converted on load), shown on the end screen and in the level list, and totalled on the home screen. Free play has no stars.
- Every constraint is now in some stage. Not done: stars only open stages by counting wins, not by number of stars.

## Languages

- English and French. Every text the player reads lives in `src/i18n.ts`, one object per language with the same shape (`Texts`), so a missing translation is a type error. The core never holds readable text: stages and difficulty grades are ids looked up there.
- The language follows the browser's own locale (`Intl`, the one it formats numbers and dates with), then its list of preferred languages, then English. The locale comes first on purpose: a French browser that lists English first is still shown French. `?lang=en` or `?lang=fr` forces one.
- French typography: a no-break space before `:`, `!` and `;`.

## Layout and input

- Fully responsive: portrait and landscape are both first-class. Layout is computed from the viewport, not fixed pixel sizes.
- Handle `devicePixelRatio` for crisp canvas output and re-layout on resize/orientation change.
- Touch targets are at least 44 px across, whatever the block size (`hitContainerBlock`, `hitControl`). The lever is the inside of the loop; a bridge takes the middle of it, so with both the lever is what is left on each side of the lanes, its target growing over the inner half of the belt. On a phone in portrait, blocks of a large level are about 25 px: playable, but the layout still wastes vertical room there.
- Nothing has been tried on a real phone yet; phone sizes were only simulated in a desktop browser.

## Commands

Requires Node >= 22.12.

- `npm run dev`: dev server
- `npm test`: unit tests (Vitest, single run); `npm run test:watch` to watch
- `npm run typecheck`: `tsc --noEmit`
- `npm run build`: typecheck, then static build to `dist/`
- `npm run campaign`: choose the campaign levels again and rewrite `src/core/campaign.levels.ts` (over a minute)

## Testing

- Unit-test `src/core/`: sorting rules, pick rules, win/lose detection, generator determinism and solvability.
- Rendering, input and audio are verified by running the game in a browser, not by unit tests.

## Deploy

Static files only, no backend. Target: GitHub Pages, so the build works from a sub-path (Vite `base: './'`). **Not published**: there is no remote yet.

Ready for it: `public/` holds the app icon, a web manifest and a service worker (`sw.js`), so the built game can be added to a home screen and played offline. The service worker is only registered in production builds; it serves from its cache and refreshes in the background, so a new version shows on the visit after it is fetched.
