---
paths:
  - "**/docs/kit/**"
  - "**/docs/.vitepress/theme/components/**"
  - "**/docs/.vitepress/theme/shared/**"
---

# Reusing the Kit

Claude Code loads this file into a session once it reads, writes, or edits a file under the design kit in `docs/kit/` or under `theme/components/` or `theme/shared/` in `docs/.vitepress/`, so it holds the rules on reusing the kit's pieces, while `.claude/docs/docs-site.md` → The Design Kit names the entries a widget reaches the kit through and the pieces each one exports. Read that section before writing a control, a card, a key, a fold, a motion gate, or a drawing helper.

- A piece of the kit is a building block every widget reaches for, such as a key, a card, a switch, a surface, or a mark, so a new widget takes the piece the kit already exports before writing its own, and no piece is written for one widget alone
- A whole widget is never taken and refilled with other information, such as the strip, the staff, the ring map, or the Station Catalog's card, because a section built that way reads as a copy of the widget it came from
- A widget for a different idea takes a form of its own, meaning its composition and the way its pieces come together, while it shares what every widget shares, meaning the palette's roles, the three faces, the small capitals, the glide curve and its timings, the stroke weights, the bubble surface, and the hand-drawn shapes of rings, tinted bands, scallops, and pen lines
- The facts and the helpers stay free to use, meaning the data, such as the stations, the passes, and the coastline, and the helpers the kit's `drawing` entry exports
- A module the theme imports statically, such as `theme/components/layout/layout.tsx`, reaches `@tidemark/kit/controls` only through a widget it loads with `defineAsyncComponent`, as the layout loads the bar's switch, because VitePress sets every module the theme imports statically into the chunk each page loads, and that entry imports every control beside its Zag machine. The kit's `package.json` declares its modules free of side effects but its sheets, so the chunk a widget loads takes only the controls that widget reads
- The same holds for a widget only some pages draw and for the data it reads, such as the coastline, the pass schedule, or a page's own figures, so `openings/openings.tsx`, `layout/layout.tsx`, and `theme/index.ts` reach each such widget through `defineAsyncComponent`, and reach a drawing written as a function through `drawnLater` in `openings/later.ts`, which keeps `data-visual` on the root the drawing returns. A piece several widgets share sits in a module importing only what that piece reads, as `lib/shared/gauges/map/pins.ts` draws the key's glyph without the coastline `coast.ts` holds, and `site:weigh` fails once the entry every page loads or one page's first load grows past its limit
- A widget's folder under `theme/components/` imports nothing from another widget's, which `oxlint`'s `no-restricted-imports` fails everywhere but `front/`, `identity/kit/`, `layout/`, `openings/`, `provenance/`, and `sandbox/`, the folders that set other widgets onto a page, so a piece two widgets share moves into the kit, or into `theme/shared/` where it belongs to no kit entry, as the wordmark in `theme/shared/marks.tsx` does
