# TypeScript Style Guide

This guide covers the TypeScript the site under `docs/` carries, meaning the VitePress configuration, the modules under `docs/.vitepress/lib/`, the theme, and the suite. No formatter reads this surface, so where `mise format` settles Python's mechanical form by running a tool, the shapes below are kept by hand and reviewed by eye, whereas correctness is gated, in that `site:lint` runs Oxlint with every category denied, `site:typecheck` runs `tsc` under the strict settings `@vue/tsconfig` sets, and `site:cruft` runs knip over unused files, exports, and dependencies. The prose conventions at `writing-style.md` and the comment rules at `code-comments.md` bind a docstring and a comment here exactly as they bind one in Python.

The site declares every component as a `.ts` module returning `h()`, and `site:typecheck` stops on a `.vue` file until `vue-tsc` can read one again, so the guide carries no rules for a single-file component yet.

---

## Line Length

A source line stays within **110 characters**, and one that would run past it wraps by shape, where only a regular expression or a glob that no wrap can split stays whole. The shapes below each carry their own technique.

### Wide Records Break One Field per Line

Where an object literal holds several fields and a row runs past the budget, it breaks to one field per line with the colons aligned, and beneath that budget it keeps the aligned single-line form.

```ts
const STATION = {
  datum : 'NAVD88',
  id    : '8418150',
  name  : 'Portland'
}
```

### Atomic Arrays Pack Several per Row

Where an array of short atomic values runs past the budget, it breaks to several values per row, each row packed to roughly 90 characters. It never breaks to one value per row, because that turns data a reader scans as a table into a column of fragments.

```ts
const REFERENCE_STATIONS = [
  '8410140', '8413320', '8418150', '8419317'
]
```

### Long String Values Wrap by Concatenation

Where one field's value is a long string that pushes its line past the budget, it wraps with `+` at a word boundary, the `+` aligned so each fragment starts at one column, and every fragment but the last ends on a space so the runtime string survives.

```ts
const TAGLINE = 'Tidemark compares the water surface a satellite measures '
              + 'against the water level a coastal gauge records.'
```

### Long Imports Break to Multiple Lines

A single-line import past the budget breaks to the multi-line shape, and where its names divide into a value side and a type side, it splits into two imports rather than one wrapped block.

```ts
import { defineConfig } from 'vitepress'
import type { UserConfig } from 'vitepress'
```

### Aligned Tabular Records Stay on One Line

Where a record's narrow fields align across rows to read as a table, that column alignment is the value the shape was chosen for, so the rows stay single-line rather than breaking one field per line, as long as each row fits the budget.

---

## Import-Block Alignment

Across a run of single-line imports with no blank line between them, the `from` keyword aligns so every `from` lands at one column, which sits one space past the longest body, so that import keeps its natural spacing and every shorter one pads out to meet it. The cap on that padding is **40 characters**, and a block that would push one line past the cap splits, leaving the longest body on its own line at its natural spacing while the rest align together.

Imports band into node builtins, then the packages the manifest names, then relative modules, one blank line between bands and each band aligning on its own. Within the package band the modules sort alphabetically.

---

## Relative Imports Name Their Extension

A relative import spells the file it reads, extension included (*`'./lib/shared/paths.ts'`*), in the configuration, the modules, the theme, and the tests alike. Vite warns on an extensionless relative import in anything its configuration loader reaches, because the native loader it plans to make the default resolves nothing a path does not spell, and Node's own type stripping takes the same view. `@vue/tsconfig` already sets `allowImportingTsExtensions`, so the spelling type-checks with no further option. `erasableSyntaxOnly` sits beside it in `docs/.vitepress/tsconfig.json`, so an `enum`, a `namespace`, or a parameter property, each of which type stripping cannot erase, fails `site:typecheck` rather than the day the loader changes. A JSON import takes `with { type: 'json' }` and a default binding for the same reason. Oxlint's `import/extensions` rule holds the spelling on every import that carries a value, and it passes over a type-only import, which is erased before anything resolves it, so that one is kept by hand.

`typescript` runs at `7.0.2`, the Go port, whose `exports` map resolves the package root to a version stub and publishes the compiler as a native binary per platform, so `docs/bun.lock` carries all twenty of them and a runner installs the one it needs. That map no longer carries `typescript/lib/tsc`, which `vue-tsc` resolves before it checks anything, so `vue-tsc` stops there with `ERR_PACKAGE_PATH_NOT_EXPORTED` and the alias it falls back to is unpublished. The site declares every component as a `.ts` module returning `h()` and carries no single-file component, so `tsc` reads the whole surface `vue-tsc` would have, in a sixth of the time, and `site:typecheck` fails on a `.vue` file appearing rather than passing over one it cannot read.

---

## Namespace Imports

A relative import pulling **three or more** symbols out of one module becomes a namespace import named for that module, so a call site reads `paths.repoRoot(...)` rather than a wide destructured body crowding the alignment column.

```ts
import * as paths from './lib/shared/paths.ts'
```

Three shapes stay in the named form whatever their symbol count, covering a data loader's `data` export under its rename, a module whose namespace name would collide with a member it exports, and a test harness whose members read as bare test functions. An import from a package rather than a relative path stays named as well.

---

## Object-Literal Colon Alignment

Inside an object literal, consecutive entries whose values fit on one line form one alignment group, padded so every colon lands at a shared column. A string wrapped by concatenation stays inside that group, because it reads as one scalar rather than as a structural value.

A single multi-line entry sorts after the scalars and aligns its colon with them, taking no blank line, so the literal reads as one block. Once a second multi-line entry appears, a blank line separates the scalar group from the nested ones and sits between each nested entry, and a lone key inside its own group drops the padding before its colon.

```ts
themeConfig: {
  outline : { level: [2, 3] },
  search  : { provider: 'local' },

  nav: [
    { link: '/sources/', text: 'Sources' }
  ]
}
```

Inside an aligned group the explicit form stays, so an entry never collapses to the shorthand and a parameter never drops its annotation, because one compact row among aligned rows breaks the block the alignment exists to make. An inline object type separates its members with commas rather than semicolons, matching the value literals it types.

---

## Equals Alignment

Across a run of consecutive single-line `const` or `let` bindings with no blank line between them, the `=` aligns so every one lands at a shared column, one space past the longest binding. The cap on that padding is **40 characters**, as it is for an import block, and a run that would push one line past the cap leaves the longest binding at its natural spacing while the rest align together.

```ts
const near  = coast.sensor - coast.standoff
const shore = shoreline(coast)
const spec  = SECTION
```

A binding whose value wraps across lines ends the run, since the `=` no longer reads as one column with its neighbors.

---

## Function-Signature Layout

A signature whose single-line form runs past the budget breaks to one parameter per line, each parameter taking a trailing comma, the annotation colons padded to one column with a space before each colon, and the closing parenthesis landing with the return type on a final line. Beneath the budget the signature stays on one line, and the threshold applies per signature, so a shorter sibling with the same parameters keeps its inline form.

```ts
export function passWindow(
  instant : string,
  radius  : number,
  station : string
): PassWindow {
```

---

## Member Order

A module's exported functions declare in alphabetical order, since TypeScript hoists a function declaration and no call-before-declaration hazard follows from sorting. Constants band above the functions, type and interface declarations band above those, and a private helper either heads the function block or sits beside its only caller rather than joining the sorted run. The constants form one band sorted by name with no blank line inside it, each docstring sitting directly above the constant it describes, so a reader finds a value where its name sorts. Where a real reading order carries meaning, that grouping holds as a deliberate exception.

---

## Parameter Order

A free function's parameters sort required before optional, alphabetically by name inside each group, where a free function is one declared at module level or nested rather than a class method or a callback a framework receives. An options object sorts into its alphabetical place rather than pinning last.

The order bends where a real idiom sets it, so a receiver the function operates on throughout stays first, a callback stays last, and a parameter whose position maps one to one onto the output's structure holds its place.

---

## Structured Config

A value that tunes an operation lives inside a record the function receives as an argument rather than as a module-scope constant the function reads out of its closure, so a test can pass its own record. The parameter defaults to a module-private record, which leaves every existing call site unchanged, and a function handing the tuning on to a helper passes the record whole rather than the fields it unpacked, so the helper reads the same record its caller was given. The test to apply is whether a test could legitimately patch the value to reach a branch, and a genuinely fixed invariant stays a banded constant.

---

## Facts the Project Already Owns

A fact the repository states somewhere else is read rather than restated, so the site cannot drift from the package. The address the site publishes at, the description it puts in its head, and the version it names all come out of `pyproject.toml` through `lib/shared/manifest.ts`, which parses the manifest and fails by name where a field it needs is missing. A second copy in TypeScript would need a `repo:audit` pin to hold it in step, and reading the one source needs no pin at all.

The format a shared fact takes follows which surfaces have to read it, and three do here, meaning the Python package and its tasks, the TypeScript the site builds from, and the workflows and mise tasks that orchestrate both.

| **Format** | **Python** | **TypeScript** | **A Workflow** |
|---|---|---|---|
| JSON | *`json`, in the standard library* | *Imported by the bundler with no plugin* | *`fromJSON`, or `jq` in a step* |
| TOML | *`tomllib`, in the standard library, and mise reads its own* | *Only through a parser the manifest declares, since the config loader cannot import one* | *Only through a parser* |
| YAML | *`pyyaml`, in the dev group* | *Only through a parser* | *The workflow's own syntax* |

A fact that has to reach all three therefore lands in JSON. The coverage total does, in that the `🌊 Pages` workflow writes what `py:total` prints into `docs/public/coverage.json` and the badge reads it off the deployed site, and so does the palette, which `Palette.shipped()` in `tidemark.identity.schemas` declares once as a Pydantic record and `docs:render` writes to `lib/shared/palette.json` for `lib/shared/palette.ts` to import, with `repo:audit` failing where the file has drifted from the declaration. Vite also tracks an imported JSON file as a dependency of the configuration, so the dev server restarts on a palette edit with no watch code. A fact one manifest already owns is read from that manifest instead of being copied into a second file.

---

## The Installed Stack First

A hand-rolled timer, frame loop, projection, file listing, or parser lands only after the packages `docs/package.json` names and the standard library have been checked for it, since the stack already carries most of what a drawing or a component reaches for (*`@vueuse/core` for a timeout, a frame loop, a reduced-motion preference, or an element's size, `d3-geo` for a projection, `tinyglobby` for a file listing, `lightningcss` for a stylesheet, `culori` for a color*). The call is checked against the declaration the resolved version ships under `docs/node_modules` rather than from memory, since a plausible call the pinned version does not carry is worse than the hand-rolled block it would replace.

---

## Closed Vocabularies

A closed set of string values is a `SCREAMING_SNAKE` array marked `as const` paired with a union type derived from it, never a TypeScript `enum`, which `erasableSyntaxOnly` rejects in any case. The array is the runtime value a walk reads and validates against, the union carries the compile-time exhaustiveness, and an `enum` would ship a redundant runtime object. A view over one vocabulary derives from it rather than restating its members, so the two cannot drift apart. Where the vocabulary lives in an imported JSON file, the union derives from that file's keys through `keyof typeof`, as `PaletteName` does, since a JSON import widens every string value to `string` while its keys stay literal, which is why the palette files each ramp under its hue's name rather than naming the hue in a value.

```ts
const DATUMS = ['MLLW', 'MSL', 'NAVD88'] as const

type Datum = (typeof DATUMS)[number]
```

---

## Comments

An inline comment is rare here, reserved for domain context a reader cannot take from the code and for a workaround that names the defect it works around, both stating logic rather than motivation per `code-comments.md`. A sequential narration of steps, a restatement of what the code already shows, and a label above a section of a function body each go, the last of them by extracting a function instead. A public export takes a doc comment where its behavior does not follow from its name and its signature.

---

## Test Tree

The site's tests live under `docs/.vitepress/tests/` in directories mirroring the modules under test (*`tests/shared/paths.test.ts` for `lib/shared/paths.ts`, `tests/theme/index.test.ts` for `theme/index.ts`*), with the shared harness files under `tests/common/`, as the package's own suite keeps them, so every file at a level of the tree is a test. `tests/common/checkout.ts` extends `test` with a `checkout` fixture that writes a scratch repository and returns the `import.meta.url` a module inside it would carry, which works because every function under `lib/` that reads the disk takes that URL as a parameter rather than reading its own. A component test mounts its component into a happy-dom document through `mount` from `@vue/test-utils` and reads it back through the wrapper that returns, whereas `tests/common/mounting.ts` holds what every component test shares beyond that, such as the stopped clock and the frame that never fires. `tests/common/renderer.ts` hands a test the Markdown renderer the site builds, releasing the one VitePress keeps for the whole process first, and `tests/common/markup.ts` and `tests/common/sheet.ts` read an element tree and a stylesheet through a parser rather than a pattern, which is how the `🪟 Served` gate reads the built site as well. `tests/common/graphs.ts` holds the analysis graphs several suites lay out and route, each built to strain a different part of the routing. `tests/common/pages.ts` lists every page the site builds, `tests/common/matchers.ts` holds the matchers the suite registers, such as `toBeHouseSentence`, and `tests/common/measure.ts` holds `spread`. An artifact sits beside what it pins rather than collecting in a directory named for the tool, so a snapshot lands next to its test file and an input corpus lands in a `fixtures/` directory inside the suite's own directory.

A suite reads as one expression over a table of cases rather than as copied blocks, the same discipline `testing.md` keeps for the Python suite, where `pytest.mark.parametrize` replaces a loop. The counterpart to reach for is `it.each` for a table of cases, `test.for` where a case also needs a fixture, since `it.each` spreads each row into the arguments and leaves no place for the test context, a custom matcher wherever one assertion shape repeats, an inline snapshot for a derived value a diff should review, and a fixture through `test.extend` wherever several files set the same ground up, which is how a scratch repository and a stopped clock are both supplied. The default theme imports virtual modules only a VitePress build provides, so a theme test mocks `vitepress/theme-without-fonts` and pins what the theme adds, leaving `site:build` to prove the real one loads.

---

## Quick-Reference Checklist

- [ ] No line past 110 characters except a regular expression or a glob that no wrap can split
- [ ] A wide record breaks one field per line with the colons aligned
- [ ] An atomic array packs several values per row rather than one
- [ ] A long string value wraps by `+` concatenation at a word boundary
- [ ] A long import breaks to multiple lines, or splits its value side from its type side
- [ ] A relative import names its file with the `.ts` extension, and a JSON import takes `with { type: 'json' }`
- [ ] A relative import of three or more symbols becomes a namespace import
- [ ] Import bands run node builtins, then packages, then relative modules, each band aligning on its own
- [ ] An inline object type separates its members with commas
- [ ] A signature past the budget breaks one parameter per line with the return type on its own line
- [ ] Exports declare alphabetically, with constants and types banded above them, and the constants form one sorted band with no blank line inside it
- [ ] Parameters sort required before optional then alphabetically, except the receiver, callback, and output-mapped idioms
- [ ] A tuning value sits in a patchable options argument rather than a module-scope constant, and the record reaches a helper whole rather than unpacked
- [ ] A closed value set is an `as const` array with a derived union rather than an `enum`
- [ ] A fact `pyproject.toml` already declares is read through `lib/shared/manifest.ts` rather than restated
- [ ] A hand-rolled timer, loop, projection, listing, or parser is checked against the installed packages first
- [ ] A fact that crosses the Python, TypeScript, and workflow surfaces lands in JSON
- [ ] Comments stay terse and state logic rather than motivation
