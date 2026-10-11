# Looper

Single-page web puzzle game: sort colored blocks by sending them around a looping conveyor belt.
Inspired by [Loop Sort](https://play.google.com/store/apps/details?id=com.Garawell.LoopSort), without the truck mechanic.

Status: **PoC, playable, in playtest.** The full loop works (pick, belt, auto-sort, win/lose) with rough visuals, a set of switchable constraints and a settings panel. Not built yet: solvability guarantee, difficulty curve, progression and saves wired in, animations, audio, deploy. Rules may still change from playtesting. Update this file as decisions become facts.

Implementation plan: `~/.claude/plans/propose-me-an-implementation-stateless-mochi.md` (milestones 1 to 3 done).

## Game rules

Base game:

- **Containers**: a fixed set along the belt, each with a fixed capacity. All blocks start inside them, unsorted. There is no other supply of blocks. Two kinds:
  - **Uncolored**: accepts any color while empty; otherwise only the color of its top block.
  - **Reserved**: for one color. It may start holding other colors; it accepts its own color only, and only when empty or when its top block already has that color.
- **Pick**: the player takes blocks out of a container from the top only: the top block, or the top N consecutive blocks. The picked blocks may have different colors.
- **Belt**: a closed loop of cells. Blocks on it circulate continuously. It holds one block per cell.
- **Placing a pick**: only allowed if the belt has room for all N blocks. They enter the belt next to their container as one contiguous group, top block first; the conveyor holds back the blocks arriving there until the whole group is on the belt.
- **Auto-sort**: when a block passes a container that accepts its color and has room, it moves in automatically. The player never sorts by hand. A picked block ignores its own container while leaving, but can re-enter it after a lap.
- **Win**: nothing on the belt; every reserved container is full of its own color, and every uncolored container is either empty or full of a single color.
- **Lose**: belt overflow, i.e. no pick is possible and nothing on the belt can be sorted anywhere.

### Optional constraints

The base game is too easy on its own (emptying whole containers wins without thinking), so difficulty comes from constraints that are **each switchable on their own**, to be tried and evaluated. Keep every new constraint a separate setting; never hard-wire one.

Rules (`Rules` in `src/core/types.ts`):

- `maxLaps` (on by default, 4): a block that goes around the belt that many times without being sorted loses the game ("Too many laps"). Each block on the belt shows its laps left.
- `beltLimit`: at most that many blocks on the belt, even if it has more cells. The HUD shows used/allowed.
- `sameColorPicks`: a pick may only take blocks of one color.
- `hiddenRatio` (setting `hiddenBlocks` switches it, default share 0.3): that share of the blocks below the top ones start with their color hidden; a block shows once it is uncovered. Top blocks are never hidden. A container holding a hidden block is never complete, so it cannot win and its last place is never held back by the fill order: it has to be dug down to that block first.
- `fillOrder`: the **reserved containers** must be filled in the level's order (one entry per reserved color). While one of them is still to be filled, the next in the order is the only container of any kind that may be completed: the block that would complete any other container (uncolored, reserved, or sequence) is refused and keeps riding. Once all reserved containers are filled, everything is free. Shown as: a strip of the ordered colors at the top; a pulsing band and a star on the one container to fill now, kept until it is filled; a red no-entry sign in the last free place of every other container that is one block from completion. No numbers on containers. With no reserved container the rule does nothing, so it needs `coloredRatio` above 0.
- `surpriseEvery`: every N belt steps, a filled container is emptied back onto the belt, if the belt has room.

Level shape (`GeneratorParams` in `src/core/generator.ts`):

- `variedSizes`: colors get between `capacity - 1` and `capacity + 1` blocks; each color has a container of exactly its size.
- `sequences`: that many containers expect a sequence of colors, bottom to top, instead of a single color; they come **in addition to** reserved and uncolored containers. As many colors are set aside to make the sequences (so 2 or more are needed to mix colors); the other colors still fill one container each. A sequence container only takes the next color of its sequence, and only on top of a correct start, so wrong blocks have to be dug out first. Each of its places is outlined in the expected color (an empty one also shows the mark faintly); no extra icon on filled places, the outline was judged enough. The fill order only concerns the single-color containers.
- Locked containers (both kinds) are extra containers that give and take nothing while locked. Each hides a few blocks, taken from the open containers, whose colors only show once it opens; so every lock has to be opened to win.
- `neighborLocks`: locked until a container next to them along the belt is filled.
- `keyLocks`: each is locked until its own key reaches it. Keys are distinct (a letter and a metal shared with their lock); a key lies under the blocks of an open container, is released onto the belt when that container is emptied, and passes every lock but its own.

Rejected after playtesting, do not bring back: a hidden belt capacity (now only as the explicit `beltLimit`), and separate source/target containers with targets opening in sequence (reduced the game to tapping the highlighted color).

### Simulation model

The belt is a ring of cells advanced in discrete ticks (`src/core/game.ts`); the renderer interpolates between ticks.

- Each tick: blocks standing next to an accepting container are sorted, then every block moves one cell if the next cell is free or being vacated, then each container with leaving blocks lets one onto its cell; then neighbor locks and the surprise dump are evaluated.
- While a container has leaving blocks, the block arriving at its cell is held, blocks behind it pile up, and the container accepts nothing.
- Laps are counted in cells actually travelled, so time spent held back does not count. A block arriving at the end of its last lap still gets its chance to be sorted there. Keys never expire.
- A pick of N is legal when the belt capacity minus blocks on the belt and blocks still leaving is at least N.

## Settings and playtest knobs

- The **Settings** button (top right) opens a panel with every knob: level shape, constraints, belt speed, level seed. "Apply and restart" saves them in `localStorage` and starts a level.
- `src/tuning.ts` holds the defaults and the list of fields the panel shows; a new setting needs an entry in both.
- The panel has two share buttons under the seed (`shareLink` in `src/ui/config.ts`). **Copy level** gives a link with the seed and every setting as URL parameters. **Copy position** adds the picks made so far and the step reached (`replay`, `at`); opening it replays them and waits, paused, in the exact same state, which works because the core is deterministic. The link's path is what matters, so it reproduces on any port. Ask for a position link when a bug report depends on what is on screen.
- URL parameters still override saved settings for a one-off (`?colors=6&fillOrder=1`); `?seed=<n>` selects a generated level, `?sample=<n>` a hand-written one from `src/core/levels/sample.ts`.
- Tap a block in a container to pick it and everything above it (toward the belt). A pick that is not allowed flashes red.
- Keys: R restart, N next level, B previous, Space pause, +/- simulation speed.
- Each color has its own mark (circle, triangle, square, ...) drawn on the block; never rely on hue alone to tell blocks apart.

## Tech stack

- **TypeScript** (strict) everywhere.
- **Vite** for dev server and static build; chosen for fast iteration during the PoC.
- **Canvas 2D** rendering with a `requestAnimationFrame` loop. No game framework for now.
- **Vitest** for unit tests.
- A richer framework (e.g. Phaser, PixiJS) may be adopted later. Keep that swap cheap: see Architecture.

## Architecture

Hard separation between game logic and everything else:

- `src/core/`: pure game logic. State, rules (pick, belt advance, auto-sort, win/lose detection), seeded level generator. No DOM, no canvas, no timers, no `Math.random`; deterministic given a seed and a list of inputs.
- `src/render/`: Canvas 2D drawing and animation. Reads core state, never mutates it.
- `src/input/`: Pointer Events (mouse + touch through one code path), translated into core actions.
- `src/audio/`: Web Audio sound effects (place, sort, container full, win, game over).
- `src/storage/`: `localStorage` persistence (settings; later current level and best scores).
- `src/ui/`: plain DOM over the canvas (settings panel).

Only `src/core/` should survive a move to another rendering framework untouched.

## Levels

- Procedurally generated from a **seed**; the same seed and settings always produce the same level.
- Generator (`src/core/generator.ts`): one full container of shuffled blocks per color, plus a few empty containers; some containers are reserved for a color that fills them exactly. Each lock adds a locked container on top of the open empty ones, so the belt needs a cell for every container: colors + empty + locks.
- Generated levels should be **solvable**. **Not done yet**: the generator only guarantees that a winning arrangement exists on paper, so some seeds may be unwinnable, more so with constraints on. A solver has to model the constraints and the lap limit.
- Difficulty should rise with level number, by turning constraints on and tightening the shape. **Not done yet.**

## Layout and input

- Fully responsive: portrait and landscape are both first-class. Layout is computed from the viewport, not fixed pixel sizes.
- Handle `devicePixelRatio` for crisp canvas output and re-layout on resize/orientation change.
- Touch targets must be comfortably tappable on a phone.

## Commands

Requires Node >= 22.12.

- `npm run dev`: dev server
- `npm test`: unit tests (Vitest, single run); `npm run test:watch` to watch
- `npm run typecheck`: `tsc --noEmit`
- `npm run build`: typecheck, then static build to `dist/`

## Testing

- Unit-test `src/core/`: sorting rules, pick rules, win/lose detection, generator determinism and solvability.
- Rendering, input and audio are verified by running the game in a browser, not by unit tests.

## Deploy

Static files only, no backend. Target: GitHub Pages, so the build must work from a sub-path (Vite `base`).
