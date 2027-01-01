# Looper

Single-page web puzzle game: sort colored blocks by sending them around a looping conveyor belt.
Inspired by [Loop Sort](https://play.google.com/store/apps/details?id=com.Garawell.LoopSort), without the truck mechanic.

Status: **PoC, playable, in playtest, with a first campaign.** The full loop works (pick, belt, auto-sort, win/lose) with rough visuals, a set of switchable constraints and a settings panel. Not built yet: solvability guarantee. The sound has only been checked by rendering it offline (levels, no errors), never by ear. Rules may still change from playtesting. Update this file as decisions become facts.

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

Machine events: the machine moves by itself, at moments that look random but follow from the level's seed (`Level.seed`, 0 for hand-written levels) through a tiny generator kept in the game state (`state.chance`, a plain number). Each interval is between 0.7 and 1.3 times the setting. Each move is announced `ANNOUNCE_STEPS` (12) steps ahead; `nextMachineEvent(state)` in `rules.ts` (with `upcomingReverse` and `upcomingBridge`) says which move comes next and in how many steps, for the screen, the music and the bots. No move happens once the game is won or lost, nor on a board that is already won. Each is its own rule:

- `reverseEvery`: about every that many belt steps, the belt reverses. A block goes into the first container that takes it, so the way round matters. Laps keep counting cells travelled whichever way they go.
- `bridgeEvery`: about that many belt steps after it last went up, the bridge comes down, cutting the belt into two loops (`state.split`), and goes back up after `bridgeDownSteps` (1.5 belt lengths, so a block caught in the wrong loop survives a lap limit of 4). The generator builds the bridge (`Level.bridge`, across the middle of the loop) only when this is on, without drawing any random number, so other levels are unchanged. While it is down, blocks stay in their own loop and a pick needs room on its own loop (`roomAt`). It only comes down once no picked block is still entering the belt (that would deadlock a loop): when due before that, it waits and comes down as soon as it can.

Level shape (`GeneratorParams` in `src/core/generator.ts`):

- `variedSizes`: colors get between `capacity - 1` and `capacity + 1` blocks; each color has a container of exactly its size.
- `sequences`: that many containers expect a sequence of colors, bottom to top, instead of a single color; they come **in addition to** reserved and uncolored containers. As many colors are set aside to make the sequences (so 2 or more are needed to mix colors); the other colors still fill one container each. A sequence container only takes the next color of its sequence, and only on top of a correct start, so wrong blocks have to be dug out first. Each of its places is outlined in the expected color (an empty one also shows the mark faintly); no extra icon on filled places, the outline was judged enough. The fill order only concerns the single-color containers.
- Locked containers are extra containers that give and take nothing while locked. Each hides a few blocks, taken from the open containers, whose colors only show once it opens; so every lock has to be opened to win.
- `keyLocks`: each is locked until its own key reaches it. Keys are distinct: a key and its lock share a metal color (gold, silver, copper, ...). No letters or numbers on them, which wrongly suggested an order to open them in; a key lies under the blocks of an open container, is released onto the belt when that container is emptied, and passes every lock but its own.

Rejected after playtesting, do not bring back: a reserved container taking its color on top of a wrong block buried underneath (it now needs a correct start, like a sequence); picks mixing several colors, even as an option (emptying whole containers made everything too easy); locks that open when a neighboring container is filled, one-sided or two-sided (judged a key lock in disguise); a hidden belt capacity (now only as the explicit `beltLimit`), and separate source/target containers with targets opening in sequence (reduced the game to tapping the highlighted color); the lever and the bridge as tools in the player's hands (tap inside the loop to reverse the belt, tap the bridge to cut it): rarely used, because they brought no advantage, so they are now the machine events above, which make the game harder instead. Also rejected: a 3D camera leaning and turning the board (judged to add nothing to the gameplay), and the underwater (`deep`) and horizon-grid (`grid`) backdrops with their worlds, lagoon and arcade (judged not good).

### Simulation model

The belt is a ring of cells advanced in discrete ticks (`src/core/game.ts`); the renderer interpolates between ticks.

- Where a block goes next is `cellAfter` in `rules.ts`: the neighboring cell the way the belt runs, or across the bridge when it is closed. Nothing else knows about direction or the bridge.
- Each tick: blocks standing next to an accepting container are sorted, then every block moves one cell if the next cell is free or being vacated (resolved loop by loop), then each container with leaving blocks lets one onto its cell; then the surprise dump is evaluated; then the belt reverses if that is due, and the bridge comes down or goes up if that is due. `tick` returns these as `GameEvent`s (`reversed`, `bridgeDown`, `bridgeUp`) like the others.
- The machine's moves are not player moves: a game is replayed exactly from its level and its picks with the steps they were made at.
- While a container has leaving blocks, the block arriving at its cell is held, blocks behind it pile up, and the container accepts nothing.
- An item is only sorted once it has moved: one that has not travelled yet is still next to the container it just left, which is how a picked block avoids going straight back.
- Laps are counted in cells actually travelled, so time spent held back does not count. A block arriving at the end of its last lap still gets its chance to be sorted there. Keys never expire.
- A pick of N is legal when the belt capacity minus blocks on the belt and blocks still leaving is at least N.

## Screens and navigation

- **Home**: Play (continues at the first open level not won yet), Levels, Free play, sound on or off, music on or off, total stars. Behind it the machine plays by itself: a level where the belt reverses and the bridge comes down, played silently by the planner (`createDemonstrator`), one level after another, each in another world.
- **Levels**: every stage with its levels as tiles showing the best stars. Any open level can be replayed. Levels open one after the other; a stage opens once 5 levels of the stage before are won, so a hard last level never blocks the way; a stage already played stays open when a new stage is added before it. `?unlock` opens everything.
- **In a level**: a bar above the board (menu, stage and level, picks against the target, belt load, restart). The menu pauses and offers resume, restart, levels, home.
- **End of a level**: stars and picks against the target, then next level, play again, or levels. Losing offers try again.
- **Free play**: any level, with the settings panel and its share links. The bar also shows the bot rating. This is the playtest lab; it has no stars.
- A plain address opens the home screen. `?stage=2&level=3` opens that campaign level. Any level or setting in the address (`?seed=`, `?colors=`, a share link) opens free play. `?world=voyage` (any world id) plays everything in that world, the campaign and the home screen included, to try it; on its own it does not open free play.
- Screens are DOM, the board is canvas. The canvas draws no text except the fill-order strip, lap counts and the `?` of hidden blocks.
- Look: a night room, glossy blocks, a belt with running treads, a deck inside the loop with the music's meter. Yellow (`SIGNAL`) is kept for what can be pressed (primary buttons) and for stars. The machine's announcements and moves are orange (`MACHINE`), since none of it can be pressed: the deck is a display. With reversals, a wheel shows which way the belt runs, and once the next reversal is announced a ring round it fills up, flashing over the last 3 steps; the bridge's disc in the middle shows one loop or two and counts down the same way, before coming down and before going up. When the machine moves, the flourishes and sounds of the old controls play.

## Free-play settings

- The settings panel (Settings button in the bar, in free play) has every knob: level shape, constraints, belt speed, level seed. "Apply and restart" saves them in `localStorage` and starts a level.
- `src/tuning.ts` holds the defaults and the list of fields the panel shows; a new setting needs an entry in both.
- The panel has two share buttons under the seed (`shareLink` in `src/ui/config.ts`). **Copy level** gives a link with the seed and every setting as URL parameters. **Copy position** adds the picks made so far and the step reached (`replay`, `at`); opening it replays them and waits, paused, in the exact same state, which works because the core is deterministic. The link's path is what matters, so it reproduces on any port. Ask for a position link when a bug report depends on what is on screen.
- URL parameters still override saved settings for a one-off (`?colors=6&fillOrder=1`); `?seed=<n>` selects a generated level, `?sample=<n>` a hand-written one from `src/core/levels/sample.ts`.
- Tap a block in a container to pick it and everything above it (toward the belt). A pick that is not allowed flashes red.
- Keys: R restart, N next level, B previous (in the campaign too, without having to win), Space pause, +/- simulation speed, Escape menu.
- **World** (group Looks, a list of names) chooses the world free play is played in. It is saved with the other settings and, being a tuning field, written into share links (`world=`); links without it open in the saved or default world.
- Old position links holding lever (`.r`) or bridge (`.b`) entries still open: those entries are skipped.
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
- `src/render/`: Canvas 2D drawing and animation. Reads core state, never mutates it. `shapes.ts` holds colors and the small drawings (blocks are sprites painted once and stamped); `draw.ts` composes a frame from one function per thing on screen; `layout.ts` places everything from the viewport, including the deck inside the loop and the bridge, on a flat board seen from above; `worlds.ts` lists the worlds (see Worlds); `backdrops.ts` paints the places behind the board; `fx.ts` holds what the game knows nothing about: sparks, confetti, rings, screen shake.
- `src/input/`: Pointer Events (mouse + touch through one code path).
- `src/audio/`: Web Audio, all synthesized: nothing to download. The belt is a music loop: each simulation step is a sixteenth note (`sound.step`). `sound.ts` is the game's sound and its effects (liked as they are after playtesting: change them with care); `music.ts` is the band; `voices.ts` the synthesis helpers both share. The band follows two things. Tension (`tensionOf` in `src/app/tension.ts`, 0 to 1 from the position: blocks close to their lap limit, belt load, blocks nothing would take, little room for a pick) sets how urgent it is, in rhythm, harmony, register and brightness rather than loudness: it rises within a bar and relaxes over three or four. Progress (the share of the level sorted) fills the band in. A completed container, or tension falling sharply, resolves on the home chord. A machine event is built up to over its announced steps (`eventIn`) and landed on. Phrases of 4 or 8 bars are drawn from a seeded generator so bars do not repeat, and each key has its own feel. Every chord uses only the key's five-note scale, and every block color is a note of that scale (heard when picked, when landing, and when passing one of the two reading heads on the belt), so nothing clashes. Each stage plays in its own key. `createInstrument` works on any audio context, so it can be rendered offline to measure it: that is the only way it has been checked so far.
- `src/storage/`: `localStorage` persistence (free-play settings, stars, sound on or off).
- `src/app/`: `runner.ts` is one level being played (the game, what the screen needs to show it moving, the picks made); `share.ts` makes and reads share links; `tension.ts` measures how tense a position is, for the music and the room.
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
- A win proves the level is winnable. **No win does not prove it is impossible.** The planner does not see through hidden blocks: what its trial copy uncovers is hidden again before it judges the position. Nor does it see the machine's moves before the player is told of them (`foresee` in `bot.ts`): in its trial copy, a reversal or a bridge coming down further away than `ANNOUNCE_STEPS` never happens, nor any move after the next; an announced one does. The bridge going back up is no surprise (it always stays down as long) and stays in.
- Next/previous level steps over seeds where no player won. A seed chosen explicitly in the settings is played anyway and shows "No win found".
- `rankByDifficulty` rates a batch of levels and returns the winnable ones, easiest first: the building block for progression.

## Campaign

- Difficulty rises gradually and each stage introduces **one** mechanism, earlier ones coming back a few at a time rather than all at once. A level is always rated with its own options, never with everything on.
- `src/core/campaign.ts` lists the stages as data: name, one-sentence introduction, generator settings, rules. Fourteen stages: the belt, reserved containers, lap limit, reverse (the belt reverses by itself), tighter belt (with a belt limit), hidden blocks, odd sizes, a mix with one empty container, lock and key, the bridge (it comes down by itself), surprise dump, sequences (bridge back), fill order, everything (reversals and bridge included). Machine events, measured with the bots (30 to 40 seeds per value): reverse every 30 steps (difficulty 0.33 to 0.37, all winnable), bridge every 30 (0.31 to 0.44, all winnable), sequences with the bridge every 90 (0.58 to 0.65), everything with both every 90 (about as hard, the planner wins less). The single-empty-container stage gets none: already the hardest around, reversals only made it harder. The texts of a stage are in `src/i18n.ts`, by stage id.
- Each stage has up to 7 levels. `selectSeeds` takes 80 candidate seeds, keeps those that actually show the stage's mechanism (`fitsStage`: enough reserved containers, since the generator leaves reserving to chance), rates them with the automatic players, keeps the winnable ones, drops the hardest fifth and anything the players mostly lose (difficulty above 0.75) when enough easier ones exist, and spreads the levels from easiest to hardest; between equally easy levels the one won in fewer picks comes first.
- That takes over a minute, so the result is stored in `src/core/campaign.levels.ts`, a **generated file**: run `npm run campaign` to rebuild it after changing a stage, the generator, the rules or the automatic players. A test checks that the stored levels are still winnable and in rising order, and fails when the file is stale.
- The first level of a stage opens on a card with the stage's introduction. Winning moves to the next level; progress is saved in `localStorage`.
- **Scoring is stars by picks**, no points for speed (the lap limit is the only time pressure). Each campaign level has a target, the fewest picks in which the planner wins it over 40 games (`fewestPicks`), stored next to its seed in the generated file. `starsFor`: one star for winning, two within one and a half times the target, three for matching or beating it. The best stars per level are saved (keyed by stage name and seed, so rebuilding the level list starts those levels clean and adding a stage moves nothing; old saves keyed by stage number are converted on load), shown on the end screen and in the level list, and totalled on the home screen. Free play has no stars.
- Every constraint is now in some stage. Not done: stars only open stages by counting wins, not by number of stars.

## Languages

- English and French. Every text the player reads lives in `src/i18n.ts`, one object per language with the same shape (`Texts`), so a missing translation is a type error. The core never holds readable text: stages and difficulty grades are ids looked up there.
- The language follows the browser's own locale (`Intl`, the one it formats numbers and dates with), then its list of preferred languages, then English. The locale comes first on purpose: a French browser that lists English first is still shown French. `?lang=en` or `?lang=fr` forces one.
- French typography: a no-break space before `:`, `!` and `;`.

## Worlds

- A world is where a level is played: a backdrop, an accent color (never yellow or orange) and whether it is played in the dark. Purely a matter of drawing, defined in `src/render/worlds.ts`, outside the core, which knows nothing of them.
- Five: `studio` (the original night room), `tundra` (aurora), `forge` (embers), `voyage` (warp), `blackout` (night, in the dark: light only around the belt, the top block of each container, the next to fill, the machine's displays and the pointer; the rest stays dimly visible).
- Backdrops (`src/render/backdrops.ts`): `night`, `warp`, `aurora`, `embers`. Each paints the whole canvas, breathes with the beat and stirs with the tension, stays dark and calm behind the machine, and stands still under reduced motion.
- Campaign: `STAGE_WORLDS` gives each stage a world. Free play has a World setting; `?world=voyage` forces one everywhere, to try it. The music's key follows the stage; the room's color follows the world.
- The board is drawn flat, from straight above. A 3D camera (perspective, tilt, sway, swings on machine events) was built and rejected after playtesting, as were the `deep` and `grid` backdrops: see the rejected list under Game rules.

## Layout and input

- Fully responsive: portrait and landscape are both first-class. Layout is computed from the viewport, not fixed pixel sizes.
- Handle `devicePixelRatio` for crisp canvas output and re-layout on resize/orientation change.
- Touch targets are at least 44 px across, whatever the block size (`hitContainerBlock`); nothing else on the board can be tapped. On a phone in portrait, blocks of a large level are about 25 px: playable, but the layout still wastes vertical room there.
- Nothing has been tried on a real phone yet; phone sizes were only simulated in a desktop browser.

## Commands

Requires Node >= 22.12.

- `npm run dev`: dev server
- `npm test`: unit tests (Vitest, single run); `npm run test:watch` to watch
- `npm run typecheck`: `tsc --noEmit`
- `npm run build`: typecheck, then static build to `dist/`
- `npm run campaign`: choose the campaign levels again and rewrite `src/core/campaign.levels.ts` (over a minute)
- `npm run image`: build the Docker image, tests included (`-- --push` publishes it: see Deploy)
- `npm version patch|minor|major`: make a version (checks types and tests, sets it in `package.json`, commits and tags `v1.2.3`)

## Testing

- Unit-test `src/core/`: sorting rules, pick rules, win/lose detection, generator determinism and solvability.
- Rendering, input and audio are verified by running the game in a browser, not by unit tests.

## Deploy

Static files only, no backend. Deployed as a Docker image, `ghcr.io/sauthieg/looper`, one tag per version. The build also works from a sub-path (Vite `base: './'`). The repository is public: https://github.com/sauthieg/looper.

- `Dockerfile`: a Node stage runs the tests and `npm run build`, so no image exists without passing tests; an unprivileged nginx serves the result on port **8080** (`docker/nginx.conf`: hashed assets are cached for good, everything else is checked at each visit, or players would stay on an old version).
- `scripts/image.mjs` (`npm run image`) decides the tags. On a clean checkout of a version's tag: that version, and `latest` unless it is a pre-release. Anywhere else: `dev`, which `--push` refuses to publish. Deploy a version by its number, not `latest`.
- `.github/workflows/image.yml` builds the image on every push to `main` and every pull request, and publishes it (amd64 and arm64) when a version tag is pushed.
- To release: `npm version minor`, then `git push --follow-tags`.
- `deploy/compose.yml` is the stack for the server (Dockge, behind Traefik on the external network `proxy`), to copy there with a `.env` made from `deploy/.env.example`. It names an exact version, which `npm version` updates (`scripts/pin-version.mjs`). The repository is public: the domain, and anything else particular to the server, goes in `.env`, never in this file.

Also ready: `public/` holds the app icon, a web manifest and a service worker (`sw.js`), so the built game can be added to a home screen and played offline. The service worker is only registered in production builds; it serves from its cache and refreshes in the background, so a new version shows on the visit after it is fetched.
