# The on-foot screen

What the survivor sees on the ground: vitals, the crosshair's prompt, the
build palette, what is carried, the six slots, the goals, the world's moment
and the server, Craft, and the death card. Markup and styles are the
`survival` section of `index.html`. `src/ui/survival-hud.ts` puts things on
the page, and `src/ui/survival-view.ts` decides what they say.
`src/ui/survival.ts` owns input, the world and when the HUD is called. It is
the parent's file. The HUD changes none of that.

## Where the words come from

`survival-view.ts` is pure: no DOM, no clock. It reads a `World` and the
item tables (`RECIPES`, `PIECE_SPECS`, `BUILDABLE`, `GOALS`) and returns
plain values. `survival-view.test.ts` tests them.

- **Craft rows** take the server's own checks from `game/act.ts`, in the
  same order:
  - already carried: `made`;
  - plain tool missing: `locked`, "Make the stone axe first";
  - not enough: `short`, "Need 1 stone, 2 fibre more";
  - otherwise `ready`.

  Every cost line shows carried against needed (`2/3 wood`) and marks what is
  short. One test runs the real `act` craft command against eight packs, from
  empty to plenty, for every recipe. The screen calls a recipe ready exactly
  when the server would make it, and gives the matching reason when the
  server would refuse.

- **Build rows** come from `BUILDABLE` and `PIECE_SPECS`. They cover every
  buildable piece in the build tool's order, with its real cost against the
  pack and one line on what it is for. Ice is a power, not a piece, and is not
  listed.
- **Vitals** are rounded and clamped to 0–100. Below 35 is `low` and below
  15 is `critical`, and each low vital says what it means and what helps
  ("Hungry · Q eats").
- **Goals** start with the three opening goals and a count ("First steps ·
  1 of 3"). Only the first unmet one carries a next step, worked out from the
  world:
  - Make a tool: what is still missing for the nearest plain tool, or "Tab
    opens Craft" once one is ready.
  - Stand in a shelter: walls and roof still to build at this camp, counted
    from the pieces already there.
  - Live through a night: stay warm until dawn.

  Once all three are met, only the optional goals still open are listed,
  under "Settled in · optional, n of 5". They are not pressed, and they unlock
  nothing.

- **The prompt** that `survival.ts` writes ("Tree · click to fell (axe)") is
  split into what is aimed at and one chip per input. Each chip shows its key
  as a key: `Click`, `Right-click`, `Click / E`, `R`. A sentence with no key
  in it stays whole.
- **The server** is one small line under the world's moment (day or night,
  in shelter, flying, nights survived). Its four states are worded honestly:
  ready, working, not checked, and unreachable ("actions wait, nothing is
  lost"). Only unreachable is shown as a warning. The HUD never claims a
  connection the API client has not reported.

## Layout

- Top left: four meters, each with its name (or what a low one means) and
  its number.
- Under the crosshair: the prompt.
- Bottom centre, one dock, from top to bottom:
  - the build palette, only while the build tool is in hand;
  - the pack, as chips: resources with counts, tools by name, and a full
    stack marked;
  - the six slots, each with its number key.
- Top right:
  - the goals;
  - the Craft, Eat and Take off buttons;
  - the moment and the server;
  - a short mouse line. The key list shows only while the mouse is free or
    refused. During captured play it is hidden, so there is no permanent
    block of instructions. The prompt shows the keys that matter for what is
    aimed at.
- Craft is a centred panel. Its header says how many recipes are ready. Each
  recipe shows its cost against the pack and why it can or cannot be made, and
  a footer shows the panel's keys.

On a coarse pointer (touch), the pad and the Use, Jump and Fly buttons sit
above the dock: `--sv-dock` grows while the palette is shown. The slot and
palette bars scroll sideways instead of running under them. On a phone held
sideways (coarse and at most 480 px tall), goal hints, optional goals and a
healthy server line are dropped. Below 720 px wide, slot labels are shortened
and palette costs fold away. The chosen piece's line still says what it needs.

Motion is limited to short fades and rises when a panel opens, the meter
width easing, and a soft pulse on a critical meter. Under
`prefers-reduced-motion: reduce`, every animation and transition in the
section is off.

## Keyboard and mouse, unchanged

- Craft still opens and closes with Tab, and Esc closes it. Focus goes to the
  first recipe that can be made, or the first recipe if none can. ↑ and ↓
  wrap through every recipe, including ones that cannot be made yet, so their
  reasons can be read; Home and End were added. Enter or Space presses a
  recipe. A recipe that is not ready has `aria-disabled` and asks for nothing
  when pressed, so the server is never sent a craft it would refuse.
- While Craft is open, a change in the pack re-renders it, so its amounts
  stay current. Focus stays on the same recipe.
- HUD buttons still never take focus from a mouse press. Only Craft's recipes
  keep focus. Mouse capture is still `survival.ts`'s (`createCaptureGate`),
  and the HUD does not touch it.
- Every id that `survival.ts` and the HUD consume is unchanged:
  - `survival`, `sv-vitals`, `sv-prompt`, `sv-slots`, `sv-pack`;
  - `sv-goals`, `sv-server`, `sv-craft`, `sv-craft-button`, `sv-eat`,
    `sv-takeoff`;
  - `sv-help`, `sv-dead`, `sv-wake`, `sv-touch`, `sv-pad`;
  - `sv-t-use`, `sv-t-jump`, `sv-t-fly`.

  The new ids are `sv-build` (the palette) and `sv-goals-head`.

## The build palette contract

The palette lists every piece, so a piece no longer has to be found by
cycling through them blind. It is two optional additions:

```ts
// HudHandlers
readonly onBuild?: (index: number) => void // index into BUILDABLE
// SurvivalHud
readonly build?: (world: World, index: number, open: boolean) => void
```

`build` folds any `index` onto the palette (`buildIndex`), so the build
tool's running turn count can be passed as it is. It shows the palette only
while `open` is true. Pieces are buttons only when `onBuild` is given. Without
it, the palette shows costs and the chosen piece but offers nothing to press.
The wiring belongs to the parent, in `survival.ts`:

```ts
onBuild: ((index) => {
  buildKind = index
  slot = 'build'
  held = undefined
  hudNow()
},
  // in hudNow():
  hud.build?.(world, buildKind, slot === 'build'))
```

Setting `slot` directly matters: `choose('build')` while already building
turns to the next piece. R, the wheel and pressing 2 again still cycle as
before.

## What is not checked

`survival-view.ts` is covered by unit tests. The DOM wiring in
`survival-hud.ts` runs in no test, because Vitest runs in Node with no DOM,
like the rest of `src/ui`'s wiring. The layout, contrast, touch placement and
transitions have not been looked at in a browser by this change. The visual
check is native and belongs to the parent.
