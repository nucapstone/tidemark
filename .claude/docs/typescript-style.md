# TypeScript Style Guide

This guide covers the TypeScript the site under `docs/` carries, meaning the VitePress configuration, the modules under `docs/.vitepress/lib/`, the theme, and the suite. No formatter reads this surface, so where `mise format` settles Python's mechanical form by running a tool, the shapes below are kept by hand and reviewed by eye. Correctness is gated instead, in that `site:lint` runs Oxlint with its correctness, pedantic, performance, and suspicious categories denied, `site:typecheck` runs `tsc` under the strict settings `@vue/tsconfig` sets, and `site:scour` runs knip over unused files, exports, and dependencies. Oxlint's style, restriction, and nursery categories stay off, so no lint sorts a key or an import. The prose conventions at `.claude/rules/writing-style.md` and the comment rules at `.claude/rules/code-comments.md` bind a docstring and a comment here exactly as they bind one in Python.

A component in the kit under `docs/kit/` is a `.tsx` module whose `setup` returns JSX, which `components` in `docs/.vitepress/lib/config/plugins.ts` compiles through `@vitejs/plugin-vue-jsx` for the site, the suite, and the talks alike, and which `tsc` checks under the `preserve` mode and the `vue` import source `@vue/tsconfig` sets, so the props a Zag.js machine hands each part spread onto the element they land on where a reader sees them (*`<label {...api.value.getRootProps()}>`*). A component under the theme is a `.tsx` module of the same shape. Neither is a single-file component, and `site:typecheck` stops on a `.vue` file until `vue-tsc` can read one again, so the guide carries no rules for one yet. The catalog page's includes of the kit's sources add the time Shiki takes to highlight them to a site build.

---

## Line Length

A source line stays within **110 characters**, and one that would run past it wraps by shape, where only a regular expression or a glob that no wrap can split stays whole. The shapes below each carry their own technique.

### Wide Records Break One Field per Line

Where an object literal holds several fields and its one-row form runs past the budget, it breaks to one field per line with the colons aligned, and beneath that budget it stays on one row.

```ts
const STATION = {
  datum : 'NAVD88',
  id    : '8418150',
  name  : 'Portland',
  note  : 'The NOAA station the comparison anchors on'
}
```

### Literals That Fit Rejoin

An object or array literal written across rows goes back onto one row, unpadded (*`{ datum: 'NAVD88', id: '8418150' }`*), once that row fits the budget at its column, unless the literal holds a comment, a function, or a template literal spanning rows.

### Atomic Arrays Pack Several per Row

Where an array of short atomic values runs past the budget, it breaks to several values per row, each row packed to roughly 90 characters, with `[` ending the statement's row and `]` standing alone on the last. It never breaks to one value per row, because that turns data a reader scans as a table into a column of fragments.

```ts
const NOAA_STATIONS = [
  '8410140', '8411060', '8413320', '8415490', '8418150', '8419317', '8419870', '8423898',
  '8443970', '8447930', '8449130', '8452660'
]
```

### Long String Values Wrap by Concatenation

Where one field's value is a long string that pushes its line past the budget, it wraps with `+` at a word boundary, the `+` aligned so each fragment starts at one column, and every fragment but the last ends on a space so the runtime string survives. A first fragment that opens a row of its own, after a `(`, an `=`, or an `=>`, sits two spaces past the `+` so its text starts in that column too.

```ts
const TAGLINE = 'Tidemark compares the water surface a satellite measures '
              + 'against the water level a coastal gauge records.'

const caption = (count: number): string =>
    `Every gauge the catalog carries, ${count} of them, `
  + 'each at its own position along the Maine coast'
```

### One Import per Module

Each module is imported by one statement, each type name in it marked with an inline `type`, as long as that statement fits the budget. Past the budget, an import mixing values and types splits into a value import and an `import type`, and any import still past the budget breaks to one name per row inside its braces.

```ts
import { type UserConfig, defineConfig } from 'vitepress'
```

### Aligned Tabular Records Stay on One Line

Where a record's narrow fields align across rows to read as a table, that column alignment is the value the shape was chosen for, so the rows stay single-line rather than breaking one field per line, as long as each row fits the budget.

---

## Import-Block Alignment

Across a run of single-line imports with no blank line between them, the `from` keyword aligns so every `from` lands at one column, which sits one space past the longest body, so that import keeps its natural spacing and every shorter one pads out to meet it. The cap on that padding is **40 characters**, and a block that would push one line past the cap splits, leaving the longest body on its own line at its natural spacing while the rest align together, and no line pads past the 110-character budget.

Imports band into node builtins, then the packages the manifest names, then relative modules, one blank line between bands and each band aligning on its own. Within the package band the modules sort alphabetically, and inside any import's braces the names sort as if no `type` were written, an uppercase letter ahead of every lowercase one. A side-effect import, such as a stylesheet or a font, stays where it stands, since modules evaluate in the order they are imported and the stylesheets cascade in that order.

---

## Relative Imports Name Their Extension

A relative import spells the file it reads, extension included (*`'./lib/shared/site/paths.ts'`*), in the configuration, the modules, the theme, and the tests alike. Vite warns on an extensionless relative import in anything its configuration loader reaches, because the native loader it plans to make the default resolves nothing a path does not spell, and Node's own type stripping takes the same view. `@vue/tsconfig` already sets `allowImportingTsExtensions`, so the spelling type-checks with no further option. `erasableSyntaxOnly` sits beside it in `docs/.vitepress/tsconfig.json`, so an `enum`, a `namespace`, or a parameter property, each of which type stripping cannot erase, fails `site:typecheck` rather than the day the loader changes. A JSON import takes `with { type: 'json' }` and a default binding for the same reason. Oxlint's `import/extensions` rule holds the spelling on every import that carries a value, and it passes over a type-only import, which is erased before anything resolves it, so that one is kept by hand.

`typescript` runs at `7.0.2`, the Go port, whose `exports` map resolves the package root to a version stub and publishes the compiler as a native binary per platform, so `bun.lock` carries all twenty of them and a runner installs the one it needs. That map no longer carries `typescript/lib/tsc`, which `vue-tsc` resolves before it checks anything, so `vue-tsc` stops there with `ERR_PACKAGE_PATH_NOT_EXPORTED` and the alias it falls back to is unpublished. The site declares every component as a `.tsx` module in the kit or a `.ts` module in the theme and carries no single-file component, so `tsc` reads the whole surface `vue-tsc` would have, in a sixth of the time, and `site:typecheck` fails on a `.vue` file appearing rather than passing over one it cannot read.

---

## Namespace Imports

A relative import pulling **three or more** symbols out of one module becomes a namespace import named for that module, so a call site reads `paths.repoRoot(...)` rather than a wide destructured body crowding the alignment column.

```ts
import * as paths from './lib/shared/site/paths.ts'
```

Three shapes stay in the named form whatever their symbol count, covering a data loader's `data` export under its rename, a module whose namespace name would collide with a member it exports, and a test harness whose members read as bare test functions. An import from a package rather than a relative path stays named as well.

---

## Object-Literal Order and Alignment

Inside an object literal, the entries whose values fit on one row come first and the entries spanning several rows follow them, each group sorted by key. A key sorts by its text without quotes, an uppercase letter ahead of every lowercase one, except in the glossary under `lib/glossary/entries.ts`, which sorts its words as a dictionary does, ignoring case. A spread divides the literal into runs that sort apart, since whichever of a key and a spread comes later wins.

Consecutive entries whose values fit on one row form one alignment group, padded so every colon lands at a shared column. A string wrapped by concatenation stays inside that group, because it reads as one scalar rather than as a structural value. A single multi-line entry aligns its colon with the scalars above it, taking no blank line, so the literal reads as one block. Once a second multi-line entry appears, a blank line separates the scalar group from the nested ones and sits between each nested entry, and a group holding one entry writes its key with no padding before the colon.

A JSON file under `docs/` is held to Prose's rules for a Python literal rather than to this section, since `docs:render` lays out every JSON file git tracks, per [`docs-site.md` → Laying Out JSON](docs-site.md#laying-out-json).

```ts
export default {
  Layout  : () => h(DefaultTheme.Layout, null, SLOTS),
  extends : DefaultTheme,

  enhanceApp: ({ app }) => {
    app.component(FIGURE, figure)
  },

  setup: () => {
    useCard()
  }
}
```

Inside an aligned group the explicit form stays, so an entry never collapses to the shorthand and a parameter never drops its annotation, because one compact row among aligned rows breaks the block the alignment exists to make. An inline object type separates its members with commas rather than semicolons, matching the value literals it types.

Wherever code iterates over an object's keys, their order is the order the output is written in, so a key moves there only once that output is checked. `svg.el` writes an attribute object's keys in order, so sorting them changes the bytes of the committed drawings, which `mise draw` then writes again, with a look at each render confirming the pictures unchanged, whereas the drawings' sheet comes out in the order Tailwind sorts its utilities.

---

## Interface Members

An interface, and an object type written one member per row, lists its required members before its optional ones, each group sorted by name, with its colons aligned as an object literal's are and each member's doc comment moving with its member. A default in a destructuring pattern that reads another name of the same pattern keeps that name ahead of it, whatever order the type takes (*`{ known = true, line = known ? 'known' : 'unknown' }`*).

---

## Equals Alignment

Across a run of consecutive `const` or `let` bindings, plain assignments, or type aliases with no blank line or comment between them, the `=` aligns so every one lands at a shared column, one space past the longest left side, its type annotation included. The cap on that padding is **40 characters**, as it is for an import block, and a run that would push one line past the cap leaves the longest binding at its natural spacing while the rest align together.

```ts
const face    = schemas.faceOf(chain.deck)
const sum     = column + apart
const surface = svg.sampled(shore, width, 4, sea)
```

A binding whose value wraps across lines closes the run as its last row, so the statement after it opens a new run, and a binding with no neighbor in its run takes a single space on either side of its `=`.

---

## Function-Signature Layout

A signature whose single-line form runs past the budget, counting its indent, its return type, and the `{` or `=>` opening its body, breaks to one parameter per line. Each parameter but the last takes a comma, the annotation colons pad to one column with a space before each colon, consecutive defaults pad so their `=` share a column, and the closing parenthesis lands with the return type on a final line. Beneath the budget the signature stays on one line, so a broken signature that fits goes back onto one, and the threshold applies per signature, so a shorter sibling with the same parameters keeps its inline form.

```ts
export function passWindow(
  instant : string,
  station : string,
  datum   : Datum  = 'NAVD88',
  radius  : number = 500
): PassWindow {
```

---

## Member Order

A module declares its types first, then its constants, then its functions, and each band keeps an order of its own:

- The type and interface declarations sort by name, since a type is erased and no order among them can be observed.
- The constants form one band with no blank line inside it, each doc comment sitting directly above the constant it describes. The band sorts in tiers and by name within each tier, where a constant reading no other constant of the module as the module loads belongs to the first tier and one that reads others belongs to the tier after the latest of them, so every constant sits below what it reads and a reader finds it where its name sorts.
- The functions sort by name in two groups, the private helpers first and the exported functions after them, with function declarations and arrow functions sorting together, since a function's body runs only when it is called, which leaves no call-before-declaration hazard in sorting them.

Code that runs while the module loads takes precedence over the bands. A constant that calls an arrow function of the module while the module loads sits below that function, since an arrow function is not hoisted, unless the helper is written as a `function` declaration, which is how `PAINTS` in `lib/shared/drawing/paint.ts` calls `schemes` from inside the constants band. A value built by a call as the module loads, such as a component `defineComponent` returns, keeps its place, since moving it moves the call. Where a real reading order carries meaning, that grouping holds as a deliberate exception as well.

---

## Parameter Order

A free function's parameters sort required before optional, alphabetically by name inside each group, where a free function is one declared at module level or nested rather than a class method or a callback a framework receives. An options object sorts into its alphabetical place rather than pinning last.

The order bends where a real idiom sets it, so a receiver the function operates on throughout stays first, a callback stays last, and a parameter whose position maps one to one onto the output's structure holds its place.

---

## Method Chains

A chain of three or more calls puts every call after the first on a row of its own, two spaces in from the statement and opening on its `.`, while the receiver and its first call stay on the statement's row, and an index or a property read following a call stays on that call's row.

```ts
const pairs = Object.entries(attributes)
  .map(([key, value]) => ` ${key}="${escape(value)}"`)
  .join('')
```

---

## Quotes and Parentheses

A string takes single quotes, and a template literal appears only where it interpolates. Where a string would otherwise contain an escaped `'`, it takes the typographic `’` when it is prose a reader sees and double quotes when it is not.

No pair of parentheses wraps a whole arrow body, returned value, initializer, argument, or array element unless removing it changes the parse, as it would around an object literal an arrow returns (*`=> ({ … })`*), so `(on: boolean): string => on ? '1' : '0'` takes none around its ternary.

---

## Structured Config

A value that tunes an operation lives inside a record the function receives as an argument rather than as a module-scope constant the function reads out of its closure, so a test can pass its own record. The parameter defaults to the record its module declares, or to the one a drawing’s tuning file exports, which leaves every existing call site unchanged, and a function handing the tuning on to a helper passes the record whole rather than the fields it unpacked, so the helper reads the same record its caller was given. The test to apply is whether a test could legitimately patch the value to reach a branch, and a genuinely fixed invariant stays a banded constant.

---

## Facts the Project Already Owns

A fact the repository states somewhere else is read rather than restated, so the site cannot drift from the package. The address the site publishes at, the description the front page takes in its head, and the version it names all come out of `pyproject.toml` through `lib/shared/site/manifest.ts`, which parses the manifest and fails by name where a field it needs is missing. A second copy in TypeScript would need a `repo:audit` pin to hold it in step, and reading the one source needs no pin at all.

The format a shared fact takes follows which surfaces have to read it, and three do here, meaning the Python package and its tasks, the TypeScript the site builds from, and the workflows and mise tasks that orchestrate both.

| **Format** | **Python** | **TypeScript** | **A Workflow** |
|---|---|---|---|
| JSON | *`json`, in the standard library* | *Imported by the bundler with no plugin* | *`fromJSON`, or `jq` in a workflow step* |
| TOML | *`tomllib`, in the standard library, and mise reads its own* | *Only through a parser the manifest declares, since the config loader cannot import one* | *Only through a parser* |
| YAML | *`pyyaml`, a runtime dependency* | *Only through a parser* | *The workflow's own syntax* |

A fact that has to reach all three therefore lands in JSON. The coverage total does, in that the `🌊 Pages` workflow writes the total `repo:tally` pools into `docs/public/coverage.json` and the badge reads it off the deployed site, and so does the palette, which `Palette.shipped()` in `tidemark.site.identity.schemas` declares once as a Pydantic record and `docs:render` writes to `lib/rendered/palette.json` for `lib/shared/identity/palette.ts` to import, with `repo:audit` failing where the file has drifted from the declaration. Vite also tracks an imported JSON file as a dependency of the configuration, so the dev server restarts on a palette edit with no watch code. A fact one manifest already owns is read from that manifest instead of being copied into a second file.

---

## The Installed Stack First

A hand-rolled timer, frame loop, projection, file listing, or parser lands only after the packages `package.json` names and the standard library have been checked for it, since the stack already carries most of what a drawing or a component reaches for (*`@vueuse/core` for a timeout, a frame loop, a reduced-motion preference, or an element's size, `d3-geo` for a projection, Node's own `fs.globSync` for a file listing, `lightningcss` for a stylesheet, `culori` for a color*). The call is checked against the declaration the resolved version ships under `node_modules` rather than from memory, since a plausible call the pinned version does not carry is worse than the hand-rolled block it would replace.

---

## Closed Vocabularies

A closed set of string values is a `SCREAMING_SNAKE` array marked `as const` paired with a union type derived from it, never a TypeScript `enum`, which `erasableSyntaxOnly` rejects in any case. The array is the runtime value a walk reads and validates against, the union carries the compile-time exhaustiveness, and an `enum` would ship a redundant runtime object. A view over one vocabulary derives from it rather than restating its members, so the two cannot drift apart. Where the vocabulary lives in an imported JSON file, the union derives from that file's keys through `keyof typeof`, as `PaletteName` does, since a JSON import widens every string value to `string` while its keys stay literal, which is why the palette files each ramp under its hue's name rather than naming the hue in a value.

```ts
type Datum = (typeof DATUMS)[number]

const DATUMS = ['MLLW', 'MSL', 'NAVD88'] as const
```

---

## Comments

An inline comment is rare here, reserved for domain context a reader cannot take from the code and for a workaround that names the defect it works around, both stating logic rather than motivation per `.claude/rules/code-comments.md`. A sequential narration of steps, a restatement of what the code already shows, and a label above a section of a function body each go, the last of them by extracting a function instead. A public export takes a doc comment where its behavior does not follow from its name and its signature.

---

## Doc Comments

A doc comment keeps `/**` and `*/` on rows of their own with every row of text between them opening on ` * `, so even a one-sentence comment spans three rows. Its prose wraps at **80 columns**, counting the indent and the ` * `, and each row takes every word that fits before it breaks, leaving a code fence and a row opening on a list marker as written. An `Args:` section lists the parameters in the signature's order, one entry per row, with the colons aligned one space past the longest name, a lone entry written `name: description`, and each continuation row hanging two spaces past the start of its entry.

```ts
/**
 * Returns where the track stands on this frame.
 *
 * Args:
 *   time : Seconds since the drawing began.
 *   was  : Where the track stood on the frame before, so a crossing is caught
 *     once.
 */
```

---

## One Folder per Feature

Every file under `docs/.vitepress/` and `docs/classroom/` sits in the folder of the feature it serves, so a folder holding folders holds no file beside them, and a new file lands in its feature's folder rather than in the one above it. A module several features read with no feature of its own goes in its level's `common/` folder, and a tool's configuration that a setting of the tool points at, such as the file each site task names through `--config`, goes in a `config/` folder. A file stays beside folders for one of three reasons alone, each named beside it in the one list a case in `tests/site/config/plugins.test.ts` holds the tree to:

- A lone core file that a `core/` or `common/` folder would hold by itself
- A file whose place a tool fixes with no setting that moves it, such as `theme/index.ts`, which VitePress loads as the theme
- A tool's configuration that no setting of its own moves into `config/`, such as `tsconfig.json`, which an editor's TypeScript language service finds only by walking up from each module

A test of one of those files sits in the place mirroring it and takes the same reason.

---

## Test Tree

The site's tests live under `tests/site/` in directories mirroring the modules under test (*`tests/site/shared/site/paths.test.ts` for `lib/shared/site/paths.ts`, `tests/site/theme/index.test.ts` for `theme/index.ts`*), with the shared harness files under `tests/site/common/`, as the package's own suite keeps them, each in a folder named for the source folder whose suites read it and `harness/` holding what every suite reads, so every file at a level of the tree is a test. `tests/site/config/vitest.config.test.ts` fails a test file whose path names no module, meaning a test outside `tests/site/common/` whose path, less `.test.ts`, names no module under `docs/.vitepress/`, its `lib/`, `docs/`, or the repository root, and a test under `tests/site/common/` naming no helper beside it. `tests/site/common/harness/checkout.ts` extends `test` with a `checkout` fixture that writes a scratch repository and returns the `import.meta.url` a module inside it would carry, which works because every function under `lib/` that reads the disk takes that URL as a parameter rather than reading its own. A component test mounts its component into a happy-dom document through `mount` from `@vue/test-utils` and reads it back through the wrapper that returns, whereas `tests/site/common/harness/mounting.ts` holds what every component test shares beyond that, such as the stopped clock, the site's drawings held or played, the keyboard's focus moved onto an element or off the page, the frame that never fires, or the stopped clock's own frames for a test that extends `test` with `frame: 'clocked'`, which run two more once the test's components leave the page, since Zag.js treats every press and focus as inside a menu until two frames after it removes a layer, the observer that tells a component the width a test lays it out at, the one that tells it an element has come onto the screen, a device whose pointer only touches, and the lengths a browser measures along a drawn path. `tests/site/common/site/renderer.ts` hands a test the Markdown renderer the site builds, releasing the one VitePress keeps for the whole process first, and `tests/site/common/harness/markup.ts` reads an element tree through a parser rather than a pattern, as `Sheet` in `tests/site/common/sheet/` reads a stylesheet, parsed once into a record per rule and per declaration (*`StyleRule`, `MediaRule`, `ContainerRule`, `Declared`*), which is how the `🪟 Served` gate reads the built site as well. `tests/site/common/drawing/drawn.ts` holds each committed drawing beside the file `mise draw` writes for it and the drawings' sheet the site serves, each built once for every suite that reads one. `tests/site/common/analysis/graphs.ts` holds the analysis graphs several suites lay out and route, each built to strain a different part of the routing, `tests/site/common/gauges/lanes.ts` builds the reading the fetch's lanes show for each suite that mounts one of their pieces, `tests/site/common/reproduce/suite.json` holds the results the Run the Suite step draws wherever a site build has no recorded run, and `tests/site/common/catalog/catalog.ts` places the Station Catalog's figure on the page beside the chip and the dot its suites press, as `tests/site/common/kit/menu.ts` places the kit's menu on the stopped clock's own frames for the suites that open and close it. `tests/site/common/site/pages.ts` lists every page the site builds, `tests/site/common/preview/preview.ts` holds the kit every preview card is drawn from beside the helpers that read a card's elements back, `tests/site/common/harness/matchers.ts` holds the matchers the suite registers, such as `toBeHouseSentence`, and `tests/site/common/harness/measure.ts` holds `spread`. `tests/site/common/front/sheer.ts` builds the grounds the sheer surface lays over the water's lines, which the palette and paint suites hold their words and marks against, while `tests/site/common/front/live.ts` stands in each section's feature for the First Soundings suites, a button whose press holds where it leads, and `tests/site/common/front/staff.ts` sets out where the page lays the staff's rows. `tests/site/common/presentations/stage.ts` sets a page out for a talk drawn on it, laid out, measured, and on a clock whose frames fire, and `tests/site/common/presentations/audio.ts` runs the talks' sound on the Web Audio stand-in `standardized-audio-context-mock` builds. An artifact sits beside what it pins rather than collecting in a directory named for the tool, so a snapshot lands next to its test file and an input corpus lands in a `fixtures/` directory inside the suite's own directory.

A suite reads as one expression over a table of cases rather than as copied blocks, the same discipline `testing.md` keeps for the Python suite, where `pytest.mark.parametrize` replaces a loop. The counterpart to reach for is `it.each` for a table of cases, `test.for` where a case also needs a fixture, since `it.each` spreads each row into the arguments and leaves no place for the test context, a custom matcher wherever one assertion shape repeats, an inline snapshot for a derived value a diff should review, and a fixture through `test.extend` wherever several files set the same ground up, which is how a scratch repository and a stopped clock are both supplied. The default theme imports virtual modules only a VitePress build provides, so a theme test mocks `vitepress/theme-without-fonts` and pins what the theme adds, leaving `site:build` to prove the real one loads. A data loader's `data` export is likewise one only the site's build writes, so the suite's configuration adds `unrecorded` from `lib/config/loaders.ts`, which serves each loader as a build with none of the files it watches serves it, and every suite draws from the fixture such a loader reads in place of a recorded run.

---

## Quick-Reference Checklist

- [ ] No line past 110 characters except a regular expression or a glob that no wrap can split
- [ ] A wide record breaks one field per line with the colons aligned, and a literal whose one-row form fits sits on one row
- [ ] An atomic array packs several values per row rather than one, its brackets on rows of their own
- [ ] A long string value wraps by `+` concatenation at a word boundary, every fragment starting in one column
- [ ] A module is imported through one statement with inline `type` names while that fits, and past the budget splits its value side from its type side
- [ ] A relative import names its file with the `.ts` extension, and a JSON import takes `with { type: 'json' }`
- [ ] A relative import of three or more symbols becomes a namespace import
- [ ] Import bands run node builtins, then packages, then relative modules, each band aligning on its own, and a side-effect import never moves
- [ ] Object entries on one row sort ahead of entries spanning rows, each group by key, and a group of one takes no padding before its colon
- [ ] Moving a key that `svg.el` writes out is followed by `mise draw` and a look at each render
- [ ] Interface members list required before optional, each group by name, and an inline object type separates its members with commas
- [ ] A run of bindings aligns its `=`, a wrapped binding closing the run and a lone binding unpadded
- [ ] A signature that fits sits on one line, and one past the budget breaks one parameter per line with its colons and defaults aligned and the return type on its own line
- [ ] A module runs types, constants, then functions, the types by name, the constants by tier and name with no blank line inside, and the private helpers ahead of the exported functions, each by name
- [ ] A constant calling an arrow function as the module loads sits below it, and a value built by a call at load keeps its place
- [ ] Parameters sort required before optional then alphabetically, except the receiver, callback, and output-mapped idioms
- [ ] A chain of three or more calls stacks one call per row at a two-space hang
- [ ] Strings take single quotes, and no parentheses wrap a whole body, value, or argument the parse does not need them around
- [ ] A tuning value sits in a patchable options argument rather than a module-scope constant, and the record reaches a helper whole rather than unpacked
- [ ] A closed value set is an `as const` array with a derived union rather than an `enum`
- [ ] A fact `pyproject.toml` already declares is read through `lib/shared/site/manifest.ts` rather than restated
- [ ] A hand-rolled timer, loop, projection, listing, or parser is checked against the installed packages first
- [ ] A fact that crosses the Python, TypeScript, and workflow surfaces lands in JSON
- [ ] A new file lands in the folder of its feature, and a file left beside folders carries its reason in the list `tests/site/config/plugins.test.ts` holds
- [ ] Comments stay terse and state logic rather than motivation
- [ ] A doc comment spans at least three rows, wraps as late as it can within 80 columns, and aligns its `Args:` colons
