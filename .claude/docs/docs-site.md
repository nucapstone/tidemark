# Docs-Site Content

The repository's `docs/` folder is the public-facing site, and the class guidance names that folder outright as the GitHub Pages source, so the pages under it are what the stakeholder, the instructor, and a general reader see. This file holds what the folder carries, what a page says, and how a page separates its states. Every page sits under `docs/pages/`, which the site's configuration names as VitePress's `srcDir`, so the pages stay apart from the assets, the public files, and the tooling beside them, and a reader looking for a page opens one folder. A page is plain Markdown written to publish as-is, so it renders on GitHub's file view the way GitHub Pages renders it. The `🌊 Pages` workflow writes the coverage total into `docs/public/` and then renders the folder with VitePress through the `site:build` task, so one deploy serves the pages and the badge's number together, and a site published from a workflow serves only what that workflow uploads.

| **Path** | **Holds** |
|---|---|
| `docs/pages/index.md` | The front page, bare Markdown that reads whole on GitHub, which the site lays out as its home page with a hero set from `lib/config/front-page.ts`, and whose Reading Order, The Data, and The Team the theme draws as a tide staff beside a plate, a card per input, and a benchmark disk |
| `docs/pages/<section>/` | One directory per section the registry in `docs/.vitepress/lib/shared/registries.ts` declares, opening on an `index.md` overview, where the navigation bar and the sidebar both derive from that registry and each sidebar entry reads its label from the page's first heading |
| `docs/pages/background/network.md` | Why a low-cost gauge's reading is unusable until its sensor's elevation has been surveyed, what that survey achieves, and what a satellite could change, drawn from the published account of Maine's network |
| `docs/pages/sources/stations.md` | Where each part of the station catalog comes from, which service publishes it, the notices a rebuild reports, and what the table leaves open |
| `docs/pages/reference/commands.md` | Every `tidemark` subcommand, with its invocation and parameters written by `docs:render` from the docstring each one carries, beside a worked example written by hand |
| `docs/pages/reference/tasks.md` | Every `mise` task, with its usage, its alias, and the tasks it waits on written by `docs:render` from the frontmatter each one declares, beside a lead-in per task group written by hand |
| `docs/pages/reference/identity.md` | Every color the palette declares, the faces the site and the charts set, and which mark belongs where, with each table of colors, roles, the series, and the marks written by `docs:render` from `Palette.shipped()` and every hex opening on a swatch on the site |
| `docs/pages/reference/records.md` | What each service's response carries, one table per record, written by `docs:render` from the record's own attribute docstrings |
| `docs/pages/reproduce/clone.md` | The path from a clone to a machine ready to fetch, covering the install, the login, where each fetch writes, and the table of `mise doctor project` checks, which `docs:render` writes from the `[doctor.checks]` tables of `.mise/config.toml` |
| `docs/pages/reproduce/gates.md` | What a change passes before it reaches `main`, meaning the one gate every row reports through, the declarations the audit reads against each other, and the totals each run publishes rather than claims |
| `docs/references.bib` | One BibTeX entry per study read in full that can guide the method, carrying the `annote` and the `priority` that `.github/CONTRIBUTING.md` → Citing a Study sets out |
| `docs/.vitepress/` | `config.ts`, the pure modules under `lib/` that the configuration and the theme read, the theme under `theme/`, the suite under `tests/`, and the configuration each of the site's tools reads, so `docs/` itself holds the pages' folder, the assets, and the three files Bun reads from the directory it runs in (*`package.json`, `bun.lock`, `bunfig.toml`*) |
| `docs/assets/` | The logo, the wordmark, and the badge glyphs the README embeds, each reached from a page by a relative path that climbs out of `docs/pages/` (*`../assets/title.svg` from the front page*) |
| `docs/public/` | `favicon.svg` beside the generated `coverage.json` and `coverage-history.json`, which VitePress copies to the root of the deployment under their original names, and which the configuration names through `vite.publicDir`, since VitePress otherwise looks for the folder inside `srcDir` |
| `docs/pages/figures/` | Every drawing a page embeds as a file, each written by `mise figures` from the module that draws it and pinned by a snapshot, so a hand edit fails the suite. A drawing a reader reaches into is rendered by the theme instead and no file is written for it. The drawing style is `visual-identity.md` → The Tide Recorder |

## The Page Stays Bare

VitePress turns the folder into the published site, and the identity at `.claude/docs/visual-identity.md` reaches it through the theme rather than through anything a page carries, so a page reads the same on GitHub's file view as on the site.

- A page reads well as bare Markdown, meaning no framework-specific frontmatter, no custom containers, and no component tags, and where a page needs a framework option (*a layout, a hidden sidebar*), the configuration sets it through VitePress's `transformPageData` hook, keyed on the page's path, rather than the page carrying it
- The front page is the one page with a layout of its own. `withFrontPage` in `lib/config/front-page.ts` gives it the default theme's home layout and its hero through `transformPageData`, beside what the page's own sections read from the repository under `FRONT_KEY`, meaning the authors and the address `pyproject.toml` declares and the first commands `reproduce/clone.md` gives. Because the hero restates the page's opening, one rule in `theme/styles/openings.css` hides what precedes the page's first section heading on the site alone. The build never checks a link the configuration sets, so `tests/config/front-page.test.ts` holds each hero link to a page that exists
- A sidebar entry takes its label from the page's first heading, which is also what VitePress reads for the page title, so a page names itself once
- A section is a directory opening on an `index.md` overview and one entry in the `SECTIONS` registry, from which the navigation bar and the sidebar both derive, so adding a page to a section needs no configuration edit and adding a section needs one entry. The entry also carries the one kind of question the section answers and what it holds today, which the front page's reading order sets on its rung and its plate, while the page a section opens on is read off the sidebar, which already orders the section's pages
- A link between pages is relative and names the `.md` file (*`sources/stations.md`, `../index.md`*), the one spelling GitHub's file view and VitePress both resolve, and an embedded asset takes a relative path opening on `./` or `../`, which VitePress requires
- `docs/.vitepress/config.ts` stays a thin assembly of functions from `lib/`, each a pure function a test calls, and it reads the site's address and description out of `pyproject.toml` rather than restating them
- A page states what is known, meaning the problem, the data, and what the code does, and never what the design does not do yet, what it has not settled, or what a later stage will work out, whereas a fact about the world or about a published study stays whatever its tense

### Marking a Page's Own Words

Every rule `markdownRules` registers in `lib/markdown/rules.ts` runs over a page as VitePress renders it, so a page stays bare Markdown and every mark arrives at render time. A rule that marks a word rewrites only a run of plain text, or for a length's letter the italic around it, which leaves a code span, an image, an existing link's address, and a heading exactly as written, because a heading's words also reach the page's outline and its sidebar entry.

| **Rule** | **What It Does** | **Where It Stops** |
|---|---|---|
| `nameMark` | Marks *every* time a page writes the project's name in its own prose, in the brand color | *A heading, a code span, and the name inside a longer or hyphenated word* |
| `lengthMark` | Sets *every* length of `z = h + d` a page writes as a lone italic letter (*`*h*`*) as a `var` element, in the drawings' italic serif and in the text step of the color the drawings give that length | *A heading, a code span, and the letter inside a longer or hyphenated word* |
| `glossaryMark` | Marks *the first* time a page writes a word the glossary carries, once per page per entry | *All of the above, plus a word already inside a link* |
| `wholeMark` | Keeps a run that reads as one word on one line, meaning a measurement beside its unit, a name beside its number, and a hyphenated compound holding a number or joining two capitalized names, and runs after the others so a word the glossary explains is already a token of its own | *A heading and a code span* |
| `placeFigures` | Puts each of a page's drawings at the end of the section `lib/config/placements.ts` names it for, or around that section's words where the drawing wraps them | *A page naming no drawing, whereas a page naming a section it no longer has fails the build* |
| `embedDrawings` | Replaces each image a page embeds with the drawing that image names, so the site's own theme paints it | *An image that names no drawing, which stays the image the page wrote* |
| `swatchMark` | Sets a swatch beside a code span holding one of the palette's hexes, painted from the custom property the palette declares for that color, the way GitHub previews a color in an issue or a pull request | *A heading, a hex the palette does not hold, and a hex inside a longer span* |

The words the site explains live in `lib/glossary/entries.ts`, one entry per word, each carrying a definition in plain language and every other spelling a page may use. An entry earns its place by being a word a reader meets on a page here rather than by being a term of the field, so one lands as the page that needs it lands. A definition is published prose, so it takes the conventions at `writing-style.md` like any other sentence, which the suite checks. Where the site has a page that treats the word at length, the entry names it and the reader is offered it.

The pieces those rules share sit in `lib/markdown/tokens.ts`, meaning the pattern that matches a phrase standing on its own, the walk that skips a heading, and the split that rewrites a run of text around each match. A new rule is a short caller of those rather than another traversal.

VitePress keeps one Markdown renderer per process and hands the first one built to every later caller, so the configuration reads through `rendering` in `lib/config/rendering.ts`, which releases the renderer with `disposeMdItInstance` before the site builds its own, both for the page headings the sidebar lists and for the setup page's first code block the front page shows. A test builds one through `tests/common/renderer.ts`, which releases the last one first. A renderer left in place is the one the build then renders every page through, which drops every rule `markdownRules` registers, whereas one released before its read settles stops the dev server, since Shiki finishes highlighting a code block after the render that asks for it, which is why `rendering` awaits the read and a code block renders through `renderAsync`.

### Carrying a Generated Block

A page that carries a table or a list the code writes brackets that span with a pair of HTML comments named for it, so the station table sits between `<!-- tidemark-stations -->` and the same comment carrying a leading slash, the way a closing HTML tag does. Neither GitHub's file view nor the site shows a comment, so a reader meets the block and never the pair around it, and the table above names which page carries which block and what each one is written from.

- The task counts each marker across the whole page and rewrites nothing unless it finds one opening marker followed by one closing marker, so a page whose own prose names a marker, in backticks for instance, is refused rather than split at that mention with the text after it lost
- A file whose format carries no comment to hold a pair, meaning the palette and the station positions the site reads, is written whole instead, so it takes no markers and a hand edit to it is replaced rather than spliced
- The sentence beside a block names what the block is written from and ends on the task that rewrites it, following `docs/pages/reproduce/clone.md`, whereas the task's own flags and the pull-request gate stay in `.github/CONTRIBUTING.md`, since a reader of the site runs neither

### Laying Out JSON

Every JSON file git tracks reads the way Prose lays out the same text read as a Python dictionary or list, with `true`, `false`, and `null` read as names, so a JSON file and a Python literal share one set of rules for order and alignment. `docs:render` lays out each one through `Document.laid` in `tidemark.docs.targets`.

- An object's keys fall in the order Prose gives a dictionary's, meaning the plain values first in alphabetical order and the collections after them, while an array keeps its order
- The colons align where Prose aligns them, within a run of entries that each fit on one row, and each level indents four spaces
- A file `docs:render` writes from a declaration reaches Prose on one line, so Prose places every line break in it
- A file written by hand, such as `docs/package.json`, `.claude/settings.json`, or a ruleset under `.github/rulesets/`, reaches Prose as it stands, so Prose starts from the line breaks its author chose, and `mise render` lays out a hand edit that `repo:audit` would otherwise fail
- Prose runs only the rules that order and lay out a literal, since `normalize-literals` would requote a string holding a double quote in single quotes, a form JSON does not have
- A tracked `.json` file holds strict JSON, since Prose cannot read a comment as part of a literal, so a file carrying one stops `docs:render` and `repo:audit` with a note naming it, even where `tsc` and `oxlint` would read that file as JSON with comments
- A file whose key order carries meaning cannot be tracked as `.json`, since the layout sorts every object's keys, which would reorder a package's `exports` conditions and change how they resolve

### Placing a Drawing

A drawing reaches a page by one of the routes below, never above the page's first heading, because a reader meets a drawing having just read the prose that needs it. Where the theme supplies the drawing, the page carries no mention of it at all. Where the page writes a plain Markdown image instead, the renderer replaces that image with the drawing itself, so the same page still shows the drawing on GitHub's file view.

| **Place** | **Declared In** | **Drawn By** |
|---|---|---|
| Inside the section that explains it, or over a region `docs:render` writes | `PLACED` in `lib/config/placements.ts`, a list per page, each entry naming the drawing beside either the section's own heading and whether the drawing wraps the section's own words, or the region as its markers name it | *The `placeFigures` rule, which writes the tag the theme resolves* |
| Under the page's last words | `CLOSES` in `lib/config/openings.ts`, which `withClosing` reads onto the page's frontmatter | *The theme's `doc-after` slot* |
| In place of the image the page embeds | `FIGURES` in `lib/config/figures.ts`, which pairs each committed file's name with the call that draws it | *The `embedDrawings` rule, which sets the drawing inside the page so the theme paints it* |

A placement names its section by that section's own words, so renaming a heading either carries its drawing along or fails the build rather than leaving the drawing somewhere a reader no longer expects it. A section ends at the next heading or at the studies the page cites, whichever comes first, and two drawings in one section follow each other in the order `PLACED` lists them. A drawing that wraps its section takes the section's words in as its own, which is how the inputs set their cards ahead of the words and the team sets its disk beside them, while the page itself still carries only its Markdown. A drawing over a region always wraps it, taking in the table the page keeps for GitHub's file view and the site's search, and a renamed region fails the build as a renamed heading does.

| **Page** | **Section** | **Drawing** |
|---|---|---|
| `index.md` | **[Reading Order](https://tidemark.fyi/#reading-order)** | *The tide staff, one rung per section, with the water rising to the rung a reader reaches for and a plate beside it* |
| `index.md` | **[The Data](https://tidemark.fyi/#the-data)** | *A card per input with its marks and its access stamps, wrapping the section's words* |
| `index.md` | **[The Team](https://tidemark.fyi/#the-team)** | *The benchmark disk beside the section's words* |
| `background/network.md` | **[Distance and Survey](https://tidemark.fyi/background/network#distance-and-survey)** | *The sum, then the survey's open wait beside the satellite's repeat* |
| `background/network.md` | **[The Height From Orbit](https://tidemark.fyi/background/network#the-height-from-orbit)** | *The measurement chain at an anchor and beside a survey's band* |
| `methods/graph.md` | **[Declaring a Step](https://tidemark.fyi/methods/graph#declaring-a-step)** | *The analysis graph* |
| `sources/coverage.md` | **[The Two Filters](https://tidemark.fyi/sources/coverage#the-two-filters)** | *The gauge map* |

A drawing carries no width of its own and scales to the column it sits in, so a box and the type inside it grow together and the drawing lines up with the prose and the tables around it.

A drawing a reader only looks at is written to `docs/pages/figures/` by `mise figures` and pinned by a snapshot, whereas one a reader reaches into is a component under `theme/components/` that draws itself in the browser, which is what the gauge map and the analysis graph each are, and no file is written for it. The committed files are named in `FIGURES` in `lib/config/figures.ts` and the components in `OPENINGS` in `lib/shared/content-schemas.ts`, and both reach a page by the routes above, so a page never says which kind it carries.

A change to a drawing is checked by looking at its render rather than at its diff, in both schemes and under the site's own toggle, since the numbers in a path show nothing a reader sees. Playwright's `colorScheme` emulation sets the operating system's preference and the `dark` class together, so a check of the toggle clicks the site's own switch against the operating system's setting rather than emulating a scheme.

### The Build’s Own Checks

`site:build` fails on a link between pages that leads nowhere, naming the file and the line, which is why the `🪚 Build` row runs it on every pull request. It does not check a fragment (*`stations.md#no-such-heading` builds*), an external link, a raw HTML `<a>` or `<img>`, or a link to a file with a known extension, which covers everything under `docs/public/`. `site:links` closes all but the external link, running lychee over the built files with no network, so the `⛓️ Links` row fails on a fragment naming no heading, a raw anchor leading nowhere, and a public file the build never wrote. An absolute link to a public file is written without the base path (*`/coverage.json`*), because VitePress prepends the base to it. A link to `references.bib` fails as a dead page link, because VitePress does not know the extension, and the file would not reach the deployment in any case, so a bibliography a reader downloads belongs under `docs/public/`.

### The Theme

The theme under `docs/.vitepress/theme/` extends the default theme and replaces none of it.

| **Piece** | **What It Does** |
|---|---|
| `src/tidemark/identity/schemas.py` | Holds the `Palette` record, whose `shipped()` declares every hue, every label hue, every neutral, each beside its purpose, each ramp step as its color beside the mix that produces it, each mark and the colors its fills take, and the order a chart's series take the hues in, the one place a color is written down, as the Pydantic record the chart theme in `tidemark.figures.theme` reads directly |
| `lib/shared/palette.json` | The same palette as `docs:render` writes it for the site, never edited by hand, which `repo:audit` holds to the declaration |
| `lib/shared/faces.json` | Each face the site and the charts set, as `Faces` in `tidemark.figures.theme` declares it with the Fontsource package and the entries the site imports, written by `docs:render`, never edited by hand, which `lib/shared/faces.ts` writes into the sheet the site loads its faces through |
| `lib/shared/title.json` | The lengths the title is built from, measured from `docs/assets/title.svg` by `Title.measured` in `tidemark.identity.title`, written by `docs:render`, never edited by hand |
| `lib/shared/stations.json` | Every gauge the catalog carries, written by `docs:render` for the map, never edited by hand |
| `lib/shared/graph.json` | The analysis graph as `Graph.shape` describes it, written by `docs:render` for the drawing on the methods page, never edited by hand |
| `lib/shared/records.json` | Each service record's fields beside the type each holds, written by `docs:render` from the same declarations as `reference/records.md` for the Reference plate on the front page, never edited by hand |
| `lib/shared/palette.ts` | Imports that file and returns the palette as CSS custom properties named `--tm-<name>`, beside each role `Roles` declares, written through `light-dark()` where the two schemes differ, and looks up the schemes in the order `light-dark()` takes them, a role's color under each, each ramp step, and the contrast ratios, computing no color of its own, while `tests/shared/palette.test.ts` holds each ramp step's color to its recorded mix inside sRGB and every `Text` role at the ratio for text on every `Ground`, and every such role but the link on the sheer surface over the water's lines, where a link takes the `deep` role |
| `lib/shared/color.ts` | Works out a color through culori where the palette records none, such as a ramp step's mix in oklch before its chroma is scaled, which the ramp suite holds against each recorded step |
| `lib/shared/timing.ts` | Holds `DURATIONS`, how long each kind of motion on the site runs, and `PAUSES`, how long the site waits before it opens a key panel or closes a card, beside the one curve every motion eases along, which `timingCss` writes onto the root as `--tm-time-<name>`, `--tm-pause-<name>`, and `--tm-glide`, with every duration but no pause a millisecond for a reader who prefers reduced motion |
| `lib/config/stylesheets.ts` | Serves each generated stylesheet as a virtual module through one Vite plugin, the faces, one `@import` per entry beside the property each kind of face is set through, as `virtual:tidemark-faces.css`, the palette as `virtual:tidemark-palette.css`, the drawings' one rule set with each scheme's colors as `virtual:tidemark-recorder.css`, the rules for a length's letter among words, which `lib/shared/letters.ts` writes, as `virtual:tidemark-letters.css`, and the curve and every duration a motion takes, which `lib/shared/timing.ts` writes, as `virtual:tidemark-timing.css`, so each joins the hashed stylesheet rather than repeating in every page's head |
| `theme/styles/tokens.css` | Maps the default theme's own `--vp-*` color variables onto the palette's roles, which is the whole of the color theming, since the default theme reads every color from those variables and each role already follows the color scheme, and leaves the sheer surface unset where a reader asks for more contrast, or for less transparency in a browser that reports it, so each widget falls back to its own opaque ground |
| `theme/styles/page.css` | Sets headings in the display face at its one weight, because the default theme sets them at 600 and the browser would otherwise synthesize a bold the face does not have, and moves a code block's language label to its far corner in the mono face, since the default theme leaves it in the body face, which is a serif here, beside the rules for tables, citations, and embedded drawings, and lays down the card surface the glossary and the map both open their cards on, as `tm-card` with its tinted `tm-card-band` and sunken `tm-card-well`, which `Card` seats in the window as `tm-card-seated` |
| `theme/styles/*.css` | One sheet per component beside it, meaning the backdrop in `depths.css`, the front page's hero, strip, reading order, inputs, and team in `splash.css`, the openings, the cadence, and the anchor panels in `openings.css`, the glossary card, the gauge map, and the analysis graph in `glossary.css`, `coast.css`, and `graph.css`, and the controls a widget builds on in `controls.css`, each imported by `theme/index.ts` in that order |
| `theme/index.ts` | Imports `vitepress/theme-without-fonts`, so the default theme's Inter files never ship, then the faces through `virtual:tidemark-faces.css`, and fills the default layout's slots, meaning `nav-bar-title-before` with `docs/assets/logo.svg` and `home-hero-info-before` with `docs/assets/title.svg`, both under `alt="tidemark"`, `home-hero-before` with the backdrop, `home-hero-after` with the strip, and `doc-after` with a page's closing drawing |
| `theme/card.ts` and `theme/motion.ts` | The two pieces the components share, meaning `Card`, which opens a card on the mark a reader reaches for, eases it in and out through the `tm-card` transition, closes it a beat after they leave, and seats it inside the window beside its mark and keeps it there as the page scrolls or the window resizes, and `useDriven`, which runs a drawing on the browser's clock from mounting to unmounting, pauses it while its plate is scrolled out of view, and holds the drawing still for as long as a reader has reduced motion on |
| `theme/choice.ts`, `theme/grip.ts`, `theme/switch.ts`, `theme/meter.ts`, and `theme/stack.ts` | The controls a widget builds on, with their look in `theme/styles/controls.css`, meaning `Choice`, a radio group whose arrow keys wrap and move the focus with the choice, `Grip`, a slider a reader drags or steps between its bounds, holding the pointer until the drag ends however it ends, `Switch`, a button that turns one thing on or off, `Meter`, the contrast one color keeps against a ground, marked at the ratios `Palette.contrasts` asks of a mark and of text, whose figure counts to a changed ratio through vueuse's `useTransition`, and `Stack`, every layer a widget trades between laid in one cell so the widget keeps one height, with every hidden layer inert |
| `theme/rising.ts` | `useRising`, which measures the reading order's staff as the page lays it out, rules it, and raises the water behind it to the rung a reader reaches for on the spring `RISE` sets, through `useDriven`, so the water runs only while the staff is on the screen and stands straight at the rung for a reader who prefers reduced motion |
| `theme/components/` | One module per piece a page carries beyond its Markdown, each a component returning `h()`, meaning the backdrop, the strip and its key, the openings, the two ways with the sum and the cadence, the reading order, the inputs, the team, the anchor panels, the glossary card, the gauge map, and the analysis graph |

- A ramp step is never written into a stylesheet as a literal `color-mix` toward black, because the build's CSS minifier folds that form into a different color than a browser computes, whereas a mix that carries a `var()` argument passes through untouched, so an alpha wash stays in CSS and a ramp step comes from the palette module
- The faces a page sets above the fold are preloaded through `transformHead`, which receives each asset already hashed and prefixed with the base path, and `preloaded` in `lib/shared/faces.ts` matches the latin file of the first entry each preloaded face names
- Body-size text that reads `--vp-c-brand-1` takes Toronto on the light ground and Toronto Mid on the dark one, per `.claude/docs/visual-identity.md` → Brand Ramp, and `tests/shared/palette.test.ts` holds each pairing at the AA ratio
- A Vue component lands only with a page that needs it, since each one enters the coverage the `🥽 Vitest` row measures

### Stylesheet Form

No formatter reads the sheets under `theme/styles/` either, so their form is kept by hand, as the TypeScript's is per `typescript-style.md`.

- Consecutive declaration rows with no blank line between them pad each property so every colon lands one space past the longest in the group, with one space after it, whereas a declaration with no row beside it, such as the only one in a rule or one in a rule written on a single row, writes `prop: value` unpadded (*`.tm-opening { margin-bottom: 2.5rem; }`*)
- A string value and an attribute selector's value take single quotes (*`[data-lit='1']`, `'Young Serif'`*), keeping double quotes only around a value that holds a `'`
- A transition or an animation reads its duration from a `--tm-time-*` property, a delay from a `--tm-pause-*` one, and its curve from `--tm-glide`, never a time of its own nor one a sheet parks in a property of its own, so a reader who prefers reduced motion takes every one as a millisecond whatever selector sets it, and a loop that would flicker at that pace runs only under `prefers-reduced-motion: no-preference`
- A width query switches at one of VitePress's own steps, `40rem`, `48rem`, or `60rem`, in the range syntax VitePress writes (*`(width < 40rem)`*), so a sheet rearranges where the page around it does, even for a reader who has raised the browser's default font size
- Declarations stay in the order they are written, grouped by what they set rather than sorted, because a shorthand written after its longhand resets it, and rule blocks stay in theirs, because the later of two equally specific rules wins

## The Rules a Page Keeps

- A page is published prose and takes the full conventions at `.claude/docs/writing-style.md`, with title-case headings per `.claude/docs/writing-style.md` → Headings, and those headings carry no emoji, unlike the README's
- A page runs substantive prose under short headings, reaching for a table only where the content is a genuine lookup a reader compares row by row, a numbered list for a procedure, and a bullet list for an enumeration, and it states no fact twice in different words
- A table spans the column it sits in, which the theme gives it by laying every table out as a table at full width instead of the default's content-sized block, so no column is sized to its own content and two tables on one page line up with each other. A two-row pairing is bullets rather than a table, per `writing-style.md` → Tables
- A page addresses two readers at once, the stakeholder who wants the finding and a general reader who wants the story, so it opens on what the result means before it names the product, the datum, or the statistic that produced it
- The sentence before a figure carrying a measured result names the task that regenerates it, so a reader can go from the picture to the command in one line, whereas a schematic says plainly that it draws no result, per `plotting.md` → Sharing the Drawings’ Voice
- A page never carries a result the repository cannot reproduce from a fresh clone
- A page answers questions about *Tidemark* alone, never teaching SWOT processing, geodesy, or the Python stack in general, so it names the product *Tidemark* reads, the correction it applies, and the reference it moves heights onto, and links the canonical documentation for anything a reader would learn from that documentation rather than from here
- A page under `docs/` is cited from a PR body by its tracked path, which the lint leaves alone because `git ls-files` returns it

## Citing a Study

A claim resting on published research cites the study with a Markdown footnote, which GitHub renders in a file view, an issue, and a pull request. VitePress renders one with no plugin of its own, so a citation needs no framework. `.github/CONTRIBUTING.md` → Citing a Study owns the form and the steps for adding a study.

- A page carries the marker alone, since `docs:render` writes every definition from the study's entry through `tidemark.citations`. That package parses a page with markdown-it-py and mdit-py-plugins, the Python ports of the markdown-it parser and the footnote plugin VitePress renders the site with, so a marker inside a code span or a fenced block cites nothing
- A label in the form of a study's key (*lowercase letters and four digits, with an optional letter after them, such as `lichtman2025`*) cites that study, and the task fails where such a label names no entry, whereas any other label stays as the page writes it
- `citeMark` in `lib/markdown/citing.ts` replaces markdown-it's `footnote_anchor_name` rule so each note's anchor is named for its key, as GitHub names its own, whereas an inline note (*written `^[...]`, with no label*) keeps its number

A study read and set aside, or never read, is documented nowhere here, and a paper's PDF stays in the parent-level `docs/papers/` under its key rather than in the repository.

## Structure Before Labels

Where a page distinguishes two states (*a gauge the comparison covers from one it skips, a pass that matched from one that did not*), reach for two sections, two lists, or two columns before a chip, a badge, or a new vocabulary word, since an invented lexicon forces every reader to learn it before reading the page whereas grouping carries the signal with no vocabulary load.
