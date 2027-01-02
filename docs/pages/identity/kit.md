# The Kit

***Tidemark*** builds every widget on its site from the pieces the workspace package under `docs/kit/` exports as `@tidemark/kit`, so a new widget takes one of these pieces before writing its own. The package has one entry for the controls a reader works a widget through, one for the chrome a widget sets around what it draws, one for the gate every moving drawing passes, and one for the helpers that write a drawing's markup and the curves its motion takes. Each entry declares its pieces once, in the `pieces.json` beside its code, naming when a widget reaches for each, what it stands in place of, and the examples it is set out in. The source of every piece follows, written by [`mise run docs:render`](../reproduce/tasks.md#docs) from those declarations.

<!-- tidemark-kit-sources -->

`docs/kit/chrome/card.tsx` holds **Card**.

<<< @/../kit/chrome/card.tsx

`docs/kit/chrome/seating.ts` holds **Card**.

<<< @/../kit/chrome/seating.ts

`docs/kit/chrome/key.tsx` holds **Mark Key** and **Key Tiles**.

<<< @/../kit/chrome/key.tsx

`docs/kit/chrome/lighting.ts` holds **Key Tiles**.

<<< @/../kit/chrome/lighting.ts

`docs/kit/chrome/reaching.ts` holds **Reach**.

<<< @/../kit/chrome/reaching.ts

`docs/kit/chrome/fitting.ts` holds **Fit**.

<<< @/../kit/chrome/fitting.ts

`docs/kit/chrome/values.tsx` holds **Every Value**.

<<< @/../kit/chrome/values.tsx

`docs/kit/chrome/intent.ts` holds **Intent**.

<<< @/../kit/chrome/intent.ts

`docs/kit/chrome/coded.ts` holds **Inline Code**.

<<< @/../kit/chrome/coded.ts

`docs/kit/chrome/inline.tsx` holds **Inline Code**.

<<< @/../kit/chrome/inline.tsx

`docs/kit/chrome/pinning.ts` holds **Pinned**.

<<< @/../kit/chrome/pinning.ts

`docs/kit/controls/accordion.ts` holds **Accordion**.

<<< @/../kit/controls/accordion.ts

`docs/kit/controls/choice.tsx` holds **Choice**.

<<< @/../kit/controls/choice.tsx

`docs/kit/controls/menu.tsx` holds **Menu**.

<<< @/../kit/controls/menu.tsx

`docs/kit/controls/pager.tsx` holds **Pager**.

<<< @/../kit/controls/pager.tsx

`docs/kit/controls/collapsible.ts` holds **Collapsible**.

<<< @/../kit/controls/collapsible.ts

`docs/kit/controls/combobox.ts` holds **Combobox**.

<<< @/../kit/controls/combobox.ts

`docs/kit/controls/dialog.ts` holds **Dialog**.

<<< @/../kit/controls/dialog.ts

`docs/kit/controls/filter.tsx` holds **Filter**.

<<< @/../kit/controls/filter.tsx

`docs/kit/controls/grip.ts` holds **Grip**.

<<< @/../kit/controls/grip.ts

`docs/kit/controls/switch.tsx` holds **Switch**.

<<< @/../kit/controls/switch.tsx

`docs/kit/controls/meter.tsx` holds **Meter**.

<<< @/../kit/controls/meter.tsx

`docs/kit/controls/slider.ts` holds **Slider**.

<<< @/../kit/controls/slider.ts

`docs/kit/controls/stack.tsx` holds **Stack**.

<<< @/../kit/controls/stack.tsx

`docs/kit/controls/tabs.ts` holds **Tabs**.

<<< @/../kit/controls/tabs.ts

`docs/kit/controls/toggle-group.ts` holds **Toggle Group**.

<<< @/../kit/controls/toggle-group.ts

`docs/kit/drawing/svg.ts` holds **Markup**.

<<< @/../kit/drawing/svg.ts

`docs/kit/drawing/timing.ts` holds **Timing**.

<<< @/../kit/drawing/timing.ts

`docs/kit/motion/motion.ts` holds **Motion**, **Driven**, **Settled**, and **Folding**.

<<< @/../kit/motion/motion.ts

<!-- /tidemark-kit-sources -->
