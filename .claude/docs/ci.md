# CI and Build Infrastructure

The workflows under `.github/workflows/`, the composite action under `.github/actions/provision/`, and the registries under `.github/` are the source of truth for what CI runs and what the repository enforces. This file holds the shape of that machinery and the decisions behind it, each one reviewed with the user and settled, so a tightening or cruft round never re-proposes what is recorded here as declined.

## The Workflows

| **Workflow** | **Fires On** | **Jobs** |
|---|---|---|
| `🌊 CI` (*`ci.yml`*) | A pull request touching anything outside the directories only the site reads, and `workflow_dispatch` | *One `check` matrix holding `🪝 Lockfile`, `🦈 Audit`, `🪻 Prose`, `🤿 Suite`, and `🗝️ Workflows`, a `🪼 Clone` job, a `🦞 Start` matrix over `debian:12`, `ubuntu:22.04`, and `ubuntu:24.04`, then the `⚓ All Clear` gate* |
| `🌊 Site` (*`site.yml`*) | A pull request touching `docs/`, the site's tasks or workflow, or the pins a build reads, and `workflow_dispatch` | *A `build` matrix holding `🪚 Build` alone, a `check` matrix holding `🦈 Audit` and the rows that read the source, a `built` matrix holding the rows that read the built site, which waits on `build`, then its own `⚓ All Clear` gate* |
| `🌊 Draft` (*`draft.yml`*) | Every push to `main`, and `workflow_dispatch` | *One `🌊 Draft` job that creates, refreshes, or denies the draft release, then the `⚓ All Clear` gate that writes the workflow step summary* |
| `🌊 Pages` (*`pages.yml`*) | A push to `main`, and `workflow_dispatch`, which `gha:roll` sends on `main` naming the release it published as the `published` input | *A `🪸 Build` job that reuses each coverage report the merged pull request's runs attached on the tree it deploys, runs under coverage each suite whose report no such run holds and attaches that suite's HTML report, writes the pooled total and its history into `docs/public/`, and builds the site with VitePress under `PUBLISHED` set from that input, a `🚢 Pages` job that deploys the result, then the `⚓ All Clear` gate* |
| `🌊 Warm` (*`warm.yml`*) | A push to `main` touching the composite action, the workflow itself, the mise pins and their lockfile, `docs/bun.lock`, or `uv.lock`, which are the files a cache key is built from, and `workflow_dispatch` | *A `🦪 Sweep` job that installs every tool, the site's packages, and the package's environment so the full tool archive, Bun's cache, Chromium's cache, and uv's cache are saved, a `🎒 GitHub Kit`, a `🎒 Package Kit`, a `🎒 Site Kit`, and a `🎒 Workflow Kit` job that each install one tool subset and save its archive, a `🧹 Prune` job that holds `actions: write` and deletes the replaced entries, then the `⚓ All Clear` gate that writes the workflow step summary* |

Every job names its runner image by release, `ubuntu-26.04`, rather than by the `ubuntu-latest` label, which GitHub moves onto a newer image on its own schedule. `ubuntu-26.04` carries its own `python3` at 3.14, which `cut.py` and `prune.py` run on, so those two scripts and the `task_io.py` they import keep to the syntax and the standard library Python 3.14 reads, whereas every other module runs on the 3.15 the project pins. The jobs running `gha:cut` and `gha:prune` provision `gh` through the composite, as the `🪸 Build` job of `🌊 Pages`, which installs every pinned tool, does for `gha:reuse`.

The CI rows, each a `mise run` of one task but `🪼 Clone` and `🦞 Start`, which run the commands a reader pastes:

| **Row** | **Task** | **Local Alias** | **Fails When** |
|---|---|---|---|
| `🪝 Lockfile` | `lock:check` | `mise lockfile` | `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, or the lockfile beside a task script drifts from its manifest, or a published advisory names a version `uv.lock`, a task script's lockfile, or `docs/bun.lock` pins |
| `🦈 Audit` | `repo:audit` | `mise audit` | Any check below fails |
| `🪻 Prose` | `py:lint` | `mise lint` | The formatter reports a rewrite or a lint finding, each shown as an annotation on the changed line through `--output-format github` |
| `🤿 Suite` | `py:cover`, then `data:pack -- --check` | `mise cover` | A test fails under coverage, the project total falls below the 95% `fail_under` threshold, or the `parts.json` the package ships hashes otherwise than the digest `packs.json` records, a check that reads no data and downloads nothing |
| `🗝️ Workflows` | `gha:lint` | | zizmor reports a finding in a workflow or in the composite action, each shown as an annotation through `--format github` |
| `🪼 Clone` | | | A command **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gives fails from the runner's checkout with no tool or package cache, per `reproducibility.md` → The Six-Month Rule |
| `🦞 Start` | | | The setup script `docs/public/start`, which the site serves at `https://tidemark.fyi/start`, or `mise test` after it fails in a job container of `debian:12`, `ubuntu:22.04`, or `ubuntu:24.04` holding the prerequisites the script checks for and `ca-certificates`, run on the checkout linked at `~/tidemark` under the workflow token in place of a login |
| `🪚 Build` | `site:build` | `mise build` | VitePress fails to build a page, a link between pages leads nowhere, or `docs/bundled.json` differs from the packages the bundle's modules and assets name, with their licenses and copyright lines |
| `🧽 Lint` | `site:lint` | | Oxlint reports a finding in the site's TypeScript, Stylelint reports a problem in its stylesheets past the baseline `docs/.vitepress/config/stylelint-suppressions.json` holds at the base commit, or the branch's baseline holds a problem the sheets no longer carry |
| `🚩 Types` | `site:typecheck` | `mise typecheck` | `tsc` reports a type error in the site's TypeScript |
| `🥽 Vitest` | `site:cover` | | A site test fails, or the site's coverage falls below 95% on statements, branches, functions, or lines |
| `🪣 Cruft` | `site:scour` | `mise scour` | knip reports an unused file, export, or dependency in the site, or an import cycle |
| `⛓️ Links` | `site:linkcheck` | `mise linkcheck` | A link, an asset, or a heading fragment in the built site names nothing the build wrote |
| `🪟 Served` | `site:proof` | `mise proof` | A mark a page in the built site carries has no rule in the sheet served beside it, that sheet sets no drawing's colors under the dark class, a query on the reader's color scheme paints a drawing's mark, a page reaches a drawing through an image, including the hashed address Vite gives it under `/assets/`, no page carries a drawing inside the prose container the sheet sizes it in, or a rule of the built sheet outside its legacy layer, a style block a built page carries, or a style a built page sets on an element writes a length, a time, an opacity, a curve, or a color no `--tm-*` value supplies, a length that places or sizes a box and an opacity in a style left out |
| `☀️ Access: Light`, `🌙 Access: Dark` | `site:axe` | `mise axe` | `axe-core` reports a violation on a page of the built site under the scheme the row names, each row running the one Playwright project its `--project` names |
| `📐 Widths` | `site:axe` | `mise axe` | A page of the built site renders wider than the viewport at 390 or 768 pixels, under the `width` Playwright project the row's `--project` names |
| `🪨 Ballast` | `site:weigh` | `mise weigh` | The theme chunk, the CSS, the sheet KaTeX ships, the entry every page loads, or one page's first load, brotlied, or a visual's data, gzipped, grows past the budget `docs/.vitepress/config/size-limit.ts` sets for it |

- `.claude/hooks/hook.sh` starts the checkout's own `.venv/bin/python` rather than going through `uv run`, and the `hooks:hook` task, which the script runs through mise for a checkout carrying a `hook.sh` that differs from its own, is the one `uv run` that opens on `--no-sync` rather than on `--exact --locked`. The hooks run on every editing tool call, and a lockfile lagging its manifest would otherwise fail the hook, which the `|| exit 1` in the script turns into a non-blocking error and so disables every denial until the relock lands. The task is declared inline in `.mise/config.toml`, and the audit, which reads the tasks from mise's own listing, exempts it by name. Both routes mean the hooks read the environment as it stands, so a clone that has not run `uv sync` yet reports a non-blocking error on each tool call until it does
- The `🪝 Lockfile` row reaches the network, in that `uv audit --locked` checks `uv.lock` and each task script's lockfile against its manifest before querying the OSV database for an advisory against each package the lockfile pins and checking each one for an adverse status such as deprecation or quarantine, which it reports without failing the row, while `bun audit` queries the npm registry for each package `docs/bun.lock` pins
- The `🪝 Lockfile` row holds `.mise/mise.lock` to what a fresh `mise lock` writes, because `mise lock --dry-run --json` prints `[]` whether a platform entry is missing or a checksum altered. `lock:check` copies the lockfile to `.cache/lock/` with `cp -p` under a trap set before the copy, runs `mise lock` at the warning level, and fails on a nonzero exit or on a `failed to resolve` line in its log, since `mise lock` exits zero on a tool it could not resolve. It then diffs the result against the copy and restores the copy through `cmp -s` on every exit, so a clean run writes nothing to the lockfile. It closes on `MISE_LOCKED_SCOPES=project mise install --dry-run --force --locked`, which fails where the lockfile holds no address for the machine's platform, scoped to the tools the project pins so that a tool a developer's own configuration pins is not held to a lockfile it never entered
- `uv audit` is a preview in uv 0.12, which `preview-features` under `[tool.uv]` in `pyproject.toml` turns on without its warning, and it exits nonzero when the OSV database cannot be reached, so an outage fails the row, rather than passing it
- `lock:lift`, aliased `mise lift`, sits beside `lock:check` in the `lock` group and runs on no row. Where `lock:check` holds each lockfile to its manifest and to the published advisories, `lock:lift` names every pin behind its newest release and writes the lift, per Lifting the Pins below
- An advisory the project accepts is named by its ID in `ignore` under `[tool.uv.audit]` in `pyproject.toml`, or in an `--ignore` on the `bun audit` line of `lock:check`, with a comment beside the ID giving the reason it is accepted, since neither list has a field for one
- The `🗝️ Workflows` row runs zizmor under its default `regular` persona, the setting that decides which kinds of finding it reports, which leaves out the findings zizmor marks pedantic. On this tree those are a missing version comment beside a pin and a missing comment above a permissions block, since a workflow here carries no comment, per Action Manifests and Pins below and `.claude/rules/code-comments.md`, and a matrix value expanded into a `run` line, since each such value is a command the workflow file itself declares
- The step running each row's command hands the workflow token to zizmor as `ZIZMOR_GITHUB_TOKEN` and to mise as `MISE_GITHUB_TOKEN`, two variables no other tool reads. The first turns on zizmor's online audits, the ones that read GitHub's API for the commits, tags, and advisories behind each pinned action, and the second lets the `mise lock` the `🪝 Lockfile` row runs read GitHub's API under the token, since `jdx/mise-action` keeps its own token inside its own step and exports it to no later one. A refused or unreachable API fails the row rather than passing it, and a clone with none of `GH_TOKEN`, `GITHUB_TOKEN`, or `ZIZMOR_GITHUB_TOKEN` set runs the offline audits alone
- A finding the project accepts is named under `ignore` for its audit in `.github/zizmor.yml`, which zizmor finds by searching from the repository root, with a comment beside the entry giving the reason it is accepted, since that list has no field for one
- Each concern takes its own row because the user chose a distinct red check per cause, and folding two into a broader row would leave one red check that no longer names which cause broke
- The site's rows sit in a workflow of their own, so the frontend and the package are read and managed apart, and each workflow carries the path filter its own rows read, per Workflows Skip With Their Paths below. Both end on a gate job of the same name, so the ruleset requires one check that whichever workflow ran reports, which is what lets a filter skip a whole workflow without stranding the merge
- The `🪚 Build` row builds the site once per workflow run and attaches it as the `site` [artifact](https://docs.github.com/en/actions/tutorials/store-and-share-data), kept for one day, which the `⛓️ Links`, `🪟 Served`, `☀️ Access: Light`, `🌙 Access: Dark`, `📐 Widths`, and `🪨 Ballast` rows fetch. Each of their tasks still depends on `site:build`, so `mise verify` and a single local run build first, whereas those rows set `SITE_BUILT`, under which `site:build` builds nothing and fails unless the `commit` file the build writes beside the site names the commit checked out. Those rows therefore fail, rather than build, on a site missing or built from another commit, and they wait on `build` alone, so a failure in the `check` matrix leaves them running
- The `🪚 Build` row and the build in `🌊 Pages` each name the `previews` cache, so each restores the preview cards under `.cache/previews/` an earlier build saved and saves them again once it succeeds, keyed on the commit with a fallback to the newest entry. `Cards` in `docs/.vitepress/lib/shared/preview/cards.ts` keys each card on the hash of its SVG, its rendition, and the renderers' pins and draws every card it finds no entry for, so an entry from an older commit only spares drawing the cards that commit drew the same. Each build saves its own entry rather than `🌊 Warm`, because the cards follow every page and stylesheet, which the push filter of `🌊 Warm` never watches. The entry `🌊 Pages` saves on `main` reaches the first run of every pull request, and an entry a pull request saves reaches that pull request's later runs alone
- The `🪚 Build` row is what runs VitePress's dead-link check before a merge, since `🌊 Pages` builds only after a merge, and the `⛓️ Links` row covers what that check leaves out, per `.claude/docs/docs-site.md` → The Build’s Own Checks
- The `🧽 Lint` row runs Stylelint twice after Oxlint. The first pass reads the baseline the base commit holds, the commit where the branch leaves `origin/main`, or the first parent of the commit checked out where no `origin/main` is fetched, which is why `site.yml` checks out two commits deep, and fails on any problem past it, so a baseline grown through `--suppress` and committed still fails. The second runs with `--suppress` against the branch's own baseline, which it writes afresh, failing where it shrank and was not committed, so the literals the legacy sheets hold only ever fall. Under GitHub Actions both passes report through `@csstools/stylelint-formatter-github`, since Stylelint 17 ships no GitHub formatter of its own, so a problem reaches the pull request as an annotation, as an Oxlint finding does. `.gitattributes` marks the baseline generated, which keeps `docs:render` from laying it out as it lays out every other JSON file git tracks. Oxlint reads the site's Tailwind classes through `eslint-plugin-better-tailwindcss`, loaded as a JS plugin, which no native rule covers
- The `🪟 Served` row reads what the build wrote rather than what a module returns, which is the only place a drawing that reaches a page through an image, or a rule keyed on an address Vite rewrites, can be seen at all, since such a rule matches under `mise serve` and matches nothing in the deployed site. Every other site row reads a module on its own, so a rewrite that keys on something Vite rewrites passes all of them. Each sheet a module writes and each committed drawing is held to the declared values by `🥽 Vitest`, where the module returns it, since the build folds those sheets into the legacy layer the row leaves out, beside the hand-written sheets Stylelint reads. The row reads each element's `style` as the server rendered it, so a length a widget measures once it mounts never reaches the row
- The `⛓️ Links` row runs with no network, so its verdict depends on the change under review rather than on whether another site is up that day. An external address is therefore checked by no row, except that a link to the site's own homepage in the README, in CONTRIBUTING, or in a file under `docs/classroom/` is mapped onto the built site and checked there. `mise linkcheck --online` checks every one by hand, through a flag the task reads rather than one it forwards, because lychee refuses `--offline` given twice and the task already passes it
- The rows and `repo:verify` list the same tasks in two homes, which the audit's `RowCheck` holds in sync
- The `🦈 Audit` row sits in both workflows, since its walk reads `docs/.vitepress/lib/`, `docs/.vitepress/theme/`, and `docs/pages/`, whose changes alone start no `🌊 CI` workflow run. In `site.yml` that row alone takes `tools`, so its provisioning step installs the package's tools and restores no cache of Bun's
- The `☀️ Access: Light` and `🌙 Access: Dark` rows run `axe-core`'s default rules through `@axe-core/playwright` over every page `site:build` writes, one test per page under Playwright Test in the headless Chromium shell `site:chromium` installs under `.cache/playwright/` at the release `docs/package.json` pins. `docs/.vitepress/config/playwright.config.ts` declares each color scheme as a project, with the reader's choice stored where VitePress keeps it and motion reduced, and starts `vitepress serve` over the built site, beside the `width` project the `📐 Widths` row runs, which reads each page's scroll width at 390 and 768 pixels. Each worker holds one browser context, whose cache takes each asset once, and a resolver rule in the launch arguments refuses every origin but the local server, since a route would turn that cache off, so after that install the row reads no network. Each row passes `--project` the one scheme it checks, so the two rows run on runners of their own and together check every page under each scheme once. Each page waits on the `data-ready` mark the theme's layout sets on the root element once every component the page loads late has rendered, and then on its fonts, and axe runs without its blank page, since the site holds no frames, which each test asserts. Each violation reaches the pull request as an annotation on the Markdown source of its page, through the reporter under `docs/.vitepress/tests/common/browser/`
- `site:lint` and `site:cover` take no alias, since `mise lint` and `mise cover` already name the package's, so each surfaces as `mise run site:<verb>`, per `.claude/docs/taxonomy.md` → Mise Tasks
- A lint finding from the `🪻 Prose` row is cleared by restructuring the source into its idiomatic shape, never by a `# prose: ignore` or a `# prose: skip`, per `.claude/docs/python-style.md` → Clearing a Finding

### The Audit Row's Checks

Each check is a class under `tidemark.tooling.repo` that extends `Check`, and its `scan` method yields one `Finding` for each divergence. The task runs every check `Audit` lists over one `Tree`, prints each finding as an annotation, and fails the row on any error, whereas a warning that `mise tasks validate` reports and each mismatch `DocstringCheck` finds between an Args section and its signature are printed as warnings and fail nothing. The row fails where:

- A README badge's pill takes a color other than Toronto as `Palette.shipped()` declares it
- The README's Python badge, the formatter's `target-version`, the `requires-python` the summary task declares, or the minor of the `python` mise pins diverges from the manifest's `requires-python`
- The `CITATION.cff` authors or repository address diverge from the manifest's, or its licenses from `docs/licenses.toml`
- The owners `.github/CODEOWNERS` assigns every path to diverge from the GitHub logins `CITATION.cff` gives the authors as their aliases
- The title of `LICENSE.md` diverges from the license `docs/licenses.toml` declares, or its copyright holders from the manifest's authors
- A file the wheel or the site ships, a release asset, or a package `docs/bundled.json` records the site's build carrying falls under no license or source `docs/licenses.toml` lists
- A committed drawing's `data-cites` names a source whose `files` in `docs/licenses.toml` leave the drawing out
- A pattern the manifest's `license-files` names matches no file in the checkout
- The hatchling build requirement is not an exact pin
- The Jinja version the summary task declares diverges from the one `uv.lock` resolves
- An action is pinned to two different commits in two homes
- Two jobs name different runner images
- The label registry and `release.yml` disagree in either direction, or a registry label sits in more than one category
- The registry carries a key beside its rows, a row leaves out its name, description, or color, a row carries a further key, or a color is not six lowercase hex digits
- Two labels share a name or a color
- A label's color is none the palette holds, or a hue the palette keeps for a label alone is one no label wears
- A mark the palette declares is missing, the hexes it carries differ from the ones the palette names for it, or a drawing in a folder a declared mark sits in is one the palette declares no mark for
- A workflow ends on no gate job, a gate job sets no name or does not wait for every other job, or a required check names no gate job
- A job other than a gate, or a workflow step inside a composite action, writes to the workflow step summary
- A template under `.github/scripts/summaries/` other than `base.md.j2` is named for no workflow, or names a word through `Cut` or `Result` that the set does not declare
- An action manifest carries a YAML anchor, which the runner's manifest parser rejects
- A task fails `mise tasks validate`
- A `uv run` a task or a script under `.mise/bin/` invokes does not open its arguments on `--exact --locked`, which a script declaring its own dependencies follows with `--script` and satisfies from the lockfile beside it
- The `required-version` in the manifest's `[tool.uv]` table differs from the `uv` mise pins, or a build constraint in that table is not an exact pin
- A `bun install` a task invokes carries neither `--frozen-lockfile` nor `--lockfile-only`, or a task runs `bunx`, which can run a copy of a tool from outside `docs/node_modules`
- A tool `.mise/config.toml` pins has no entry in `.mise/mise.lock` at that version, or the entry lacks a `url` or a `checksum` for a platform the lockfile records for any other tool, which is the half of the lockfile's check that needs no network, beside the snapshot `lock:check` takes
- A workflow passes the provisioning action an input its manifest does not declare, which GitHub only warns about before running the action on its defaults, or the `🌊 Warm` push filter omits a file a cache key hashes
- The tool subsets the workflows install differ from the subsets a `🌊 Warm` job saves
- A region a page takes from one of the repository's declarations has drifted from it, which `docs:render --check` reports, covering the label table in `.github/CONTRIBUTING.md` and the version of each tool pin in the Tooling table of `.claude/CLAUDE.md` beside the regions the pages carry
- A task a pull-request row runs is no dependency of `repo:verify`, or the reverse
- The site's coverage provider and `vitest` differ in version, or the major of `@types/node` differs from the major of the `node` mise pins

## The All Clear Gate

Each pull-request workflow ends on a gate job named `⚓ All Clear` that runs `if: always()`, reads the `needs` context as JSON, writes a workflow step summary, and exits with the verdict. The ruleset therefore requires one check per workflow rather than one per row, and a reader opens the workflow run's summary to see what passed in one line.

- The gate provisions the toolchain through the composite action and then runs `mise run gha:summarize`, which fills in the template under `.github/scripts/summaries/` named for the workflow's file, falling back to `base.md.j2`, and reads the branch and the commit from the variables the runner sets. `summarize.py` fills it in through minijinja, which it declares in its own inline script metadata and reaches through the `uv run --exact --locked --script` shebang rather than on the runner's interpreter, with `summarize.py.lock` beside it holding the version and hash of minijinja, which depends on no other package
- A template names each word of a closed set `.mise/tasks/gha/task_io.py` declares through the set, as `Cut.CREATED` for the `created` path `gha:cut` emits or `Result.SKIPPED` for a job's result, so the `🦈 Audit` row fails a word its set lacks
- The gate reads the result of every job it waited on as one verdict, so any failed row fails it, and the `🌊 Draft` summary names which of the created, refreshed, and denied paths the cut took, where a denied cut and a cut that reached none of them both fail the job the gate reads
- Every summary links each coverage report its workflow run attached, reading the `python-coverage` and `site-coverage` outputs a job exposes, and names the commit `COMMIT` carries, which `ci.yml` and `site.yml` set to the head of the pull request's branch rather than the merge commit the runner checks out
- The `🦈 Audit` row confirms that the context the ruleset requires is the name of a gate job some workflow carries, so renaming the gate fails the pull request before it can strand the ruleset
- A required check whose workflow a filter skipped stays pending and blocks the merge, which is why `ci.yml` and `site.yml` name their gate alike, with the filter overlap that keeps every pull request firing one of the two set out under Workflows Skip With Their Paths below

## Workflows Skip With Their Paths

A pull request that touches only the site's pages or its `docs/.vitepress/` folder starts no `🌊 CI` workflow run, unless it touches the identity page, the files `docs:render` writes under `docs/.vitepress/lib/rendered/`, or the drawings under `docs/pages/figures/` whose citations the captions read. One that touches nothing the site reads starts no `🌊 Site` workflow run, so an untouched surface costs no runner at all.

| **Piece** | **What It Does** |
|---|---|
| `ci.yml`'s filter | Takes `'**'` and excludes the directories only the site reads, then names again the files `docs:render` writes under `docs/.vitepress/lib/rendered/`, the drawings under `docs/pages/figures/` whose citations the captions read, and the identity page, so a change anywhere else fires it |
| `site.yml`'s filter | Names `docs/**`, the faces under `src/tidemark/site/identity/fonts/` the preview cards are set in, the site's own tasks and workflow, `pages.yml` and `gha:roll`, which the site's suite reads for the deploy a release starts, the provisioning action, the tool pins a build reads, and the Markdown files lychee checks |
| The shared gate name | Both workflows end on a job named `⚓ All Clear`, so the ruleset requires one check and whichever workflow ran reports it |

- The two filters overlap rather than partition, in that `ci.yml` keeps `docs/bun.lock`, `docs/bunfig.toml`, `docs/package.json`, the marks and badge glyphs under `docs/assets/` and `docs/public/`, the files `docs:render` writes under `docs/.vitepress/lib/rendered/`, the drawings under `docs/pages/figures/`, and the identity page, which `🪝 Lockfile` and `🦈 Audit` read, whereas `site.yml` keeps the tool pins for the same reason and the faces under `src/tidemark/site/identity/fonts/` the preview cards are set in
- Every pull request fires at least one of them, because `ci.yml` excludes only paths `site.yml` names, which is what keeps a required check from stranding on a pull request no workflow ran
- The gate name is shared rather than distinct, so the ruleset carries one context instead of one per workflow, and the audit's `GateCheck` reads the gate names as a set and holds that set to the contexts the ruleset requires
- A `workflow_dispatch` run carries no filter and runs every row of the workflow it names
- No workflow runs the rows on a push to `main`, so a row a filter wrongly skipped is not run again after the merge. `🌊 Pages` still builds the site on every such push and runs each suite whose report no run of the merged tree attached, a suite a filter skipped among them, so it fails on a broken build or a failing suite

## Provisioning Runs Through One Composite

Every matrix row installs its tools through `.github/actions/provision`, which reads the `min_version` floor from `.mise/config.toml`, installs that mise, and runs `mise install` against the pins and the checksums in `.mise/mise.lock`, so a version moves in one file and every row follows. `🪼 Clone` is the one job that installs mise through its installer rather than the composite, taking the newest release a reader following **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gets rather than the `min_version` floor, so the row fails once a new mise breaks the commands that page gives. A job restores only what its commands read, because the full toolchain and both package caches run to several hundred megabytes and a restore is time every row spends before its command starts:

| **Job** | **`tools`** | **`caches`** |
|---|---|---|
| `🪝 Lockfile` | *Every pinned tool* | `bun` |
| The `🪸 Build` job of `🌊 Pages` | *Every pinned tool* | `bun uv` |
| `🦪 Sweep` | *Every pinned tool* | `bun chromium uv` |
| `🦈 Audit`, `🪻 Prose`, `🤿 Suite` | `python uv` | `uv` |
| Every `⚓ All Clear` gate | `python uv` | *None* |
| The site rows | `aqua:lycheeverse/lychee bun node` | `bun`, and `bun chromium` on the two Access rows |
| `🗝️ Workflows` | `zizmor` | *None* |
| `🪼 Clone` | *Every pinned tool, through mise's installer and `mise install` rather than the composite* | *None* |
| `🦞 Start` | *Every pinned tool, through the setup script, mise's installer, and `mise install` rather than the composite* | *None* |
| The `🌊 Draft` job of `🌊 Draft`, `🧹 Prune` | `gh` | *None* |
| `🎒 GitHub Kit`, `🎒 Package Kit`, `🎒 Site Kit`, `🎒 Workflow Kit` | *The subset each is named for* | *None* |

- The composite takes a `save` input defaulting to `false`, which becomes `cache_save` on `jdx/mise-action` and selects `actions/cache/restore` or `actions/cache` for each package cache. Every caller therefore restores whatever it finds, and only a caller passing `save: 'true'` writes anything back
- The `caches` input names the caches a job restores, meaning `bun`, Bun's install cache keyed on the hash of `docs/bun.lock`, `chromium`, the headless shell under `.cache/playwright/` keyed on the `@playwright/test` pin in `docs/package.json`, and `uv`, uv's cache keyed on the runner's system, the Python release mise installs, and the hash of `uv.lock`. `pyyaml` and `tree-sitter` publish no wheel for the pinned Python, so uv builds both from their source distributions wherever it syncs the environment, and `🦪 Sweep` runs `uv cache prune --ci` after its `uv sync`, which leaves only those built wheels in the entry it saves, since a wheel the index serves downloads as fast as a restore. uv reads a built wheel only for the source distribution it was built from, so an entry restored through the fallback key never stands in for another release
- Whether Bun's cache earns its restore is unmeasured, since no workflow run of the site rows exists yet, so the first one is compared against a `workflow_dispatch` workflow run that passes no `caches`, and a tie retires it as well
- The `tools` input names a subset of the pinned tools, and mise runs a task with the rest missing because `auto_install` is off. `jdx/mise-action` hashes the subset's names into its cache key, so each subset is an archive of its own, which is why `🌊 Warm` carries a Kit job per subset, and the `🦈 Audit` row fails where the subsets the workflows install differ from the subsets a saving job saves. The composite sets `cache_max_age_days` to `0`, which keeps out of the key the 30-day period `jdx/mise-action` would add, so `gha:prune` reads every archive of one subset as one cache and deletes each one a newer archive replaced
- No site task calls Python, which is what lets the site rows leave it out. `site:linkcheck` reads the site's homepage and base path through `projectFacts` in `lib/shared/site/manifest.ts`, the reader the site's configuration uses, which node loads through its own type stripping as it does the helpers `site:proof` imports, and maps each link to the homepage onto the built site
- The composite asks Bun for its cache directory with `bun pm cache --cwd docs`, because the workflow step starts at the repository root, where no `package.json` sits and the bare command exits 1 with nothing printed, which the workflow step's own guard against an empty path would turn into a failure on every row
- `🌊 Warm` only fills caches, in that its `🦪 Sweep` job installs the tools, runs `site:chromium`, which runs `site:install` first, and syncs the package's environment, and nothing else. It runs no test, because `actions/cache` saves at the end of a job that succeeded, so a failing test on `main` would otherwise leave every later pull request without a cache, and `🌊 Pages` deploys a push to `main` only once each suite has passed on that tree, on the merged pull request or in its own run
- `🌊 Warm` is the one caller passing `save: 'true'`, whereas every row of `🌊 CI` and the `🪸 Build` job of `🌊 Pages` take the default. A workflow run restores what its own branch or the default branch wrote and never what another branch wrote, so a cache a pull request saved would reach no other pull request

## Caches and Schedules

| **Declined** | **Because** |
|---|---|
| *The paid cache SKU, larger runners, or any other billed product* | The repository runs on the organization's plan and uses no paid add-on, so the per-repository cache ceiling and the seven-day eviction window are fixed constraints |
| *A cache of executable output in a job that carries a secret* | Executable output restored into a privileged job is a code-execution path the moment a trigger change opens a write from a pull request into a privileged restore, and the repository carries no secret today, while the jobs holding a write permission (*the `🌊 Draft` cut, the `🌊 Pages` deploy, and the `🌊 Warm` prune*) restore nothing |
| *A scheduled workflow run* | Every workflow triggers on `push`, `pull_request`, or `workflow_dispatch`, because a scheduled workflow run spends runner minutes with nothing new to check, and where periodic work would solve a problem, accept the cost and say so rather than reaching for a timer |

## Action Manifests and Pins

- GitHub resolves YAML anchors in workflow files, whereas its action-manifest parser rejects them with `Anchors are not currently supported`, so an anchor stays legal in a workflow and forbidden inside `.github/actions/provision/action.yml`, with the `🦈 Audit` row failing on any anchor in a manifest. Neither `actionlint` nor `yaml.safe_load` catches this, so a green local lint is no evidence
- Every `uses:` outside the repository names a full commit SHA, the repository's Actions settings require it, and the `🦈 Audit` row fails when the same action is pinned to two commits in two homes
- A pin carries no trailing version comment, because a comment drifts, and no dependency bot runs, so a pin moves through `mise lift -- --write`, which names each pinned commit by the tag it carries, per Lifting the Pins below
- Every workflow step names the provisioning action in GitHub's self-repository form, `$/.github/actions/provision`, which GitHub resolves at the commit the workflow is running, rather than from whatever the workspace holds when the step starts, per [Find and customize actions](https://docs.github.com/actions/how-tos/write-workflows/choose-what-workflows-do/find-and-customize-actions). The form needs runner 2.336.0 or later, and zizmor's `self-repository` audit fails a step that names it through `./`
- Every `actions/checkout` step sets `persist-credentials: false`, since no later step in any job runs a git command against the remote, and zizmor's `artipacked` audit fails a checkout that leaves the job's token where git reads it for the rest of the job

## Lifting the Pins

`lock:lift` reads each pin from the report of the manager that resolves it and prints one table of every pin behind its newest release, shaped as Markdown so it pastes into a pull request as it prints. Each row names the current and the newest version, whether the lift crosses a major version, the newest release's age in days, and each advisory `uv audit` or `bun audit` reports against the current version that the newest one is past.

| **Pins** | **Read Through** |
|---|---|
| The tools `.mise/config.toml` pins | *`mise outdated --bump --json --local`, each newest release dated through `mise ls-remote --json`* |
| The `min_version` floor, the mise every CI row installs | *`mise outdated --bump --json aqua:jdx/mise@<floor>`, which reports the floor as that release of mise* |
| `uv.lock` and each task script's lockfile | *`uv lock --upgrade --dry-run`, each release dated through the PEP 751 lockfile `uv pip compile --format pylock.toml` writes, which names each file's upload time* |
| The hatchling build requirement, the build constraints, and each task script's inline pins | *That same `uv pip compile` lockfile, since no lockfile upgrade moves an exact requirement* |
| `docs/package.json` | *`bun outdated`, each release dated through `bun info`* |
| Each action a workflow or the composite action pins by commit | *The latest release `gh release view` names and the commit each tag carries as `git ls-remote --tags` lists them* |

- A lift crosses a major version where it changes the left-most non-zero part of the version, the part a caret range holds steady in npm's semver, so `0.33.1` to `0.34.0` crosses one as `4.25.2` to `5.1.1` does, whereas `2026.7.0` to `2026.9.0` crosses none
- `-- --try` lifts every pin in a scratch clone carrying the checkout's uncommitted changes and untracked files, builds `.venv` again on the interpreter the lift pins, and runs `mise verify` there. Where the whole lift fails, it tries again holding back each major lift in turn, so the report names the lift that breaks the tree. Each attempt writes its log under `.cache/lift/`, and the clone is renamed for the sweep, leaving the checkout as it was
- `-- --write` writes the tool pins and the floor into `.mise/config.toml` with `required-version` beside the `uv` pin, each exact requirement where `pyproject.toml` or a script spells it out, the site pins into `docs/package.json` at exact versions with the `overrides` entry holding the same package, and each action's commit into the workflows and the composite action. It upgrades `uv.lock` and each script's lockfile through `uv lock --upgrade-package`, refreshes `docs/bun.lock` through `bun update`, locks and installs the lifted tools, runs `mise relock`, and runs `docs:render`, which lays out `docs/package.json` and writes each lifted tool's version into the Tooling table of `.claude/CLAUDE.md`, so the lift lands as one diff. Given both flags, the write follows a passing trial
- `-- --hold <pin>` leaves the pin the table names where it stands under either flag, and the table still lists it, whereas a name the table does not list stops the task with status `2` before any trial or write

### Held Back

A major lift the code cannot meet stays where it stands, so the table keeps listing it and a write names it under `--hold` until the release that blocks it moves.

### Rechecking the Eager Packages

`EAGER` in `tidemark.tooling.startup.imports` names each package whose own imports load as each runs, since each raises once they load lazily, and `tidemark.sources.gauges.frames` imports `pandera.backends.base.builtin_checks` by name, since that import alone registers pandera's built-in checks and a lazy one never runs. `tidemark.sources.swot.schemas` imports `xarray.backends.netCDF4_` by name for the same reason, because only that import registers the `netcdf4` engine `Subset.cut` opens a whole pass through. Each workaround goes once a release carries the fix, so a lift checks every one:

- When `mise lift` moves one of the packages `EAGER` names to a new release, run that entry's reproduction below with the entry removed, drop the entry once it passes, and read the state of the upstream issue the entry's comment names
- Drop the explicit pandera import once `mise x -- uv run --locked python -c "from pandera.polars import Field; Field(isin=[1])"` passes without it rather than raising `KeyError: 'isin'`
- Drop the explicit xarray import once `mise x -- uv run --locked python -c "from xarray.backends.plugins import list_engines; assert 'netcdf4' in list_engines()"` passes without it rather than raising `AssertionError`

A reproduction runs with its entry removed through the command below, which lets that one package's imports load lazily for the run, so it fails while the defect stands, whereas the reproduction alone passes with the entry in place:

```bash
mise x -- uv run --locked python -c "import sys; f = sys.get_lazy_imports_filter(); sys.set_lazy_imports_filter(lambda i, n, l: (i or '').partition('.')[0] == '<entry>' or f(i, n, l)); <reproduction>"
```

| **Entry** | **Reproduction** |
|---|---|
| `_pytest` | `import pytest; raise SystemExit(pytest.main(['-q', '--co', 'tests/hooks/route.py']))` |
| `pandas` | `import pandas; pandas.DataFrame({'a': [1]})` |
| `polars` | `from polars import int_ranges, int_range; int_ranges(0, 3); int_range(3)` |
| `pyarrow` | `import pyarrow.compute as pc; pc.sum` |
| `requests` | `import warnings, requests; requests.__version__; warnings.simplefilter('error'); requests.Session()` |

## The Registries

The things the repository needs on GitHub are written down in the repository and applied from there rather than clicked into place, so the diff is the review:

| **Registry** | **Declares** | **Applied By** | **Audited By** |
|---|---|---|---|
| `.github/labels.toml` | Every label's name, color, and description | *`mise run gha:sync:labels`, through `gh label create --force`, reporting a live label the registry lacks rather than deleting it, and `mise run docs:render`, which writes the label table in `.github/CONTRIBUTING.md`* | The label check in `repo:audit`, both ways against `release.yml`, plus each row's keys, its hex shape, and the uniqueness of names and colors |
| `.github/release.yml` | The release-notes categories in priority order, so a pull request with two labels files under the earlier one | *GitHub, at `--generate-notes` time* | The same check |
| `.github/rulesets/main.json` | Main-branch protection, meaning a pull request with squash as the only merge method, a linear history, no deletion, no force push, and `⚓ All Clear` required | *`mise run gha:sync:rulesets`, creating each ruleset by `POST` or updating it in place by name through `PUT`* | The gate check in `repo:audit` |
| `.github/rulesets/tags.json` | Tag protection covering every tag, meaning no update and no deletion | *`mise run gha:sync:rulesets`* | |
| `.github/settings.toml` | The repository's merge, feature, Dependabot, secret scanning, Actions, and Pages settings, under the field and endpoint names GitHub's REST API gives them | *`mise run gha:sync:rulesets`, sending every setting on every run* | |

A ruleset file is JSON written by hand, so `docs:render` lays it out the way Prose lays out a Python literal and `repo:audit` fails one that drifts, per [`docs-site.md` → Laying Out JSON](docs-site.md#laying-out-json).

Two rulesets the organization owns are already active on this repository and no file here declares them, `classroom50-protect-submission-history` enforcing no force push and no deletion on the default branch and `classroom50-feedback-base-lock` locking a `feedback` branch this repository does not carry, both unbypassable. So the no-deletion and no-force-push rules `main.json` names are enforced twice over, and removing them from the file would not loosen either one.

`gha:sync:rulesets` also sends the repository the settings `.github/settings.toml` declares, beside the homepage and the topics `pyproject.toml` declares, and both apply tasks mutate GitHub state and wait for explicit approval like any other mutation, per `CLAUDE.md` → Agent Authorization:

| **Setting** | **Value** |
|---|---|
| Merge methods | Squash only, with merge commits and rebase merges disabled |
| Head branch | Deleted on merge, with the update-branch suggestion on |
| Squash commit | The pull request title as the commit title and the pull request body as its message |
| Homepage | The bare domain of the `Homepage` address `pyproject.toml` declares, `tidemark.fyi`, while `[project.urls]` keeps the full address the site is built for |
| Topics | The keywords `[project]` in `pyproject.toml` declares, sent through the endpoint that replaces every topic the repository carries |
| Features | Discussions, Projects, and the wiki written off on every run, so a toggle on the settings page cannot leave one on |
| Dependabot | Alerts on and security updates off |
| Secret scanning | [Secret scanning](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning) and [push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection) on, which GitHub runs free on a public repository |
| Vulnerability reporting | [Private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately) on, so a reader reports a flaw to the maintainers without opening a public issue |
| Actions | Every action pinned to a commit, and a read-only workflow token that cannot approve a pull request review |
| Pages | Built by the `🌊 Pages` workflow rather than from a branch and served at the homepage's domain with HTTPS enforced. The task updates the site through `PUT` where one exists and otherwise creates it through `POST` from its build type alone, because the [Pages API](https://docs.github.com/en/rest/pages/pages) takes the domain and the HTTPS setting only on an update |

The About box on the repository's page shows Releases in its sidebar and hides Packages and Deployments, each set by hand through the gear beside About.

## The Draft on Every Merge

`draft.yml` runs on every push to `main`, and `gha:cut` reads the repository's releases for the version `pyproject.toml` carries, taking one of the paths below from what it finds. It creates a draft with `--generate-notes` when no release carries that version, rewrites an existing draft's whole body as the notes GitHub's release-notes endpoint generates, so the list covers every pull request merged since the last published release, opens both on the line naming `mise run site:replay -- <version>`, and fails the workflow run naming the version bump as the fix when a published release carries it. A read that fails for any reason other than the release being absent fails the workflow run as well, because a draft reserves no tag and a second create would leave two drafts for one version.

The created draft and the refreshed one both record `main` as the place the tag will be written, and the roll publishes the draft with `--target` naming the commit it read, so the tag points at the commit whose `packs.json` pins the files the release carries, as `release.md` → Main's Commit sets out. The script runs on the runner's own `python3` and the `gh` the job provisions through the composite. The full procedure lives at `.claude/docs/release.md`.

## Declined for the Data

No workflow touches a release's data. `tidemark update` fetches and packs the tars on the machine of the person running it and pins them in `packs.json` for a pull request, and `gha:roll` uploads the pinned files from that machine's `.cache/releases/` and publishes the draft, fetching and packing nothing, as `release.md` → Release Day sets out, while `release.md` → The Release's Data sets out what each release carries.

| **Declined** | **Because** |
|---|---|
| *A workflow fetching the data, on a dispatch from the roll or on a merge* | Two environments' secrets have to be kept alive in the repository, artifacts passing tars between jobs count against the 2 GB of storage GitHub Team includes, whereas `tidemark update` reads the logins the machine already holds and fails in the terminal that started it |
| *A scheduled run of any kind* | A release's data are pulled when `tidemark update` runs, so a timer either pulls data no release will carry or adds a step that has to be remembered, as A Scheduled Workflow Run in Caches and Schedules above sets out for every workflow |
| *A stamp asset, a label, or text on the draft recording the pull* | The roll publishes the draft at the commit whose `packs.json` pins each file it carries, so that commit is the record, and the draft carries the pinned files and the site alone |
| *A rule reading the draft's tars as fresh enough by their age* | `tidemark update` is the check that a commit's data match what the sources serve, and the release follows an update run on the commit it publishes, so no clock decides whether data are current |
| *A GitHub App and a tag ruleset guarding the Publish button* | Publishing goes through the roll alone, which `release.md` → Release Day states as the rule, and a guard would add an App, its key, and a ruleset bypass to keep alive for a button nobody is meant to press |

## Coverage Is Published, Not Committed

The `🤿 Suite` row runs `py:cover`, which runs the suite under `pytest-cov` and fails when the project total falls below `fail_under = 95` in `[tool.coverage.report]`. The same table sets `precision = 2`, because coverage.py rounds the total to that precision before comparing it, so at the default of zero a total between 94.5% and 95% would pass. It also sets [`include_namespace_packages`](https://coverage.readthedocs.io/en/latest/config.html#report-include-namespace-packages), because every subpackage of `src/tidemark` but `cli` is a namespace package, which coverage.py skips when it looks for files no test executed, so a module no test imports counts against the floor rather than dropping out of the report. The `🥽 Vitest` row holds the site's suite to 95% on statements, branches, functions, and lines through `site:cover`. On each push to `main`, the `🌊 Pages` workflow reuses the report each suite's run on the merged tree attached, running a task only for a suite whose report no such run holds, as Reusing a Measured Report below sets out, and `repo:tally -- --publish-to docs/public` pools the two suites into one total. That total extends the one [coverage.py's FAQ](https://coverage.readthedocs.io/en/latest/faq.html) defines, the statements and branches the suite executed over every statement and branch it could have, to the statements and branches Vitest counts. It adds the two as coverage.py's own `Numbers`, so the whole number it writes into `docs/public/coverage.json` rounds exactly as coverage.py rounds its own, and the VitePress build copies that file to the root of the deployment beside the built pages, where the README's shields.io dynamic JSON badge reads it. Each suite fails below 95% on its own, so the pooled total never can.

- The published totals are numbers alone, because the site is public while the repository is private, so neither HTML report, each printing the source it measures, nor coverage.py's JSON report, which carries every file path and missing line, is ever published
- Each suite's HTML report is attached instead to every run that measures it, as the `python-coverage` artifact of the `🤿 Suite` row and the `site-coverage` artifact of the `🥽 Vitest` row, and from the `🪸 Build` job for each suite it runs again. The upload runs whether or not the suite passed, since a falling total is when a reader wants the lines, and `site:cover` sets Vitest's `reportOnFailure` so a failing test still leaves a report to attach. Each report is kept for 14 days rather than the repository's 90, since every artifact counts against the storage the organization's repositories share, and an upload past that allowance fails the row that makes it
- Both reports take the stylesheet `docs:render` writes to `docs/.vitepress/lib/rendered/coverage.css` from the palette. coverage.py reads it as `[tool.coverage.html].extra_css`, and a Vitest coverage reporter in `docs/.vitepress/lib/config/coverage.ts` appends it to the sheet every page of the site's report links, since Vitest's HTML report takes no stylesheet and no title of its own. The sheet sets both reports' page, ink, links, rules, syntax colors, and typefaces from the roles the site's own tokens read, each switching with the reader's color scheme through `light-dark()`, so the two reports read alike and follow a dark scheme together, which Vitest's own report never does. The sheet's tests hold every color the sheet sets text in to the **4.5:1** contrast WCAG asks of text against the page, a raised surface, and each line tint under both schemes. Each report is titled with the commit `COMMIT` names, and with *"the working tree"* where it is unset, as on a laptop
- `coverage-history.json` holds the twenty most recent pooled totals, each beside its commit, which every `🌊 Pages` workflow run reads back from the deployed site and extends, so the trend its summary sets out needs no data branch, no gist, and no number committed into a pull request. A site that answers `404` starts a new history, a second workflow run on a commit the history already holds replaces that commit's earlier total, and any other failed read fails the workflow run, since writing over it would drop every total it kept
- GitHub Pages serves each file with `max-age=600` and caches it whatever query string or cache header a request carries, so a workflow run reading the history within ten minutes of the last deploy can read it one total short, which drops that total from the trend and leaves the badge's own number untouched
- The totals are written into `docs/public/` ahead of the build rather than into its output, which VitePress clears before it writes, and `.gitignore` covers both generated files
- The `🪸 Build` job holds `contents: read` beside `actions: read` and `pull-requests: read`, the two permissions `gha:reuse` reads the merged pull request and its runs with, all three read-only, and the `🌊 Pages` job holds only `id-token: write` and `pages: write` and runs only `actions/deploy-pages`, the two-job layout that action documents, so the suites and the packages they install never run beside the deploy token
- Neither the `🌊 Pages` workflow run nor either row writes a workflow step summary of its own, each printing its terminal table alone, so the `⚓ All Clear` gate stays the only writer
- Codecov was declined because its app needs an organization owner and its project status posts on a private repository only under the paid Pro plan, and a patch gate through `diff-cover`, a gist, a data branch, a number committed inside each pull request, and a static floor badge were each declined as well

### Reusing a Measured Report

The ruleset requires a pull request's branch to stand level with `main` before it merges, so the merged pull request's head carries the tree its squash commit deploys, and whichever of the `🌊 CI` and `🌊 Site` workflows ran on that head has already measured its suite on it. The `🪸 Build` job therefore runs `gha:reuse` ahead of the suites.

- `gha:reuse` reads the pull request that merged the commit `COMMIT` names through GitHub's listing of the pull requests a commit belongs to, lists the runs on that pull request's head, and keeps the newest run of each workflow whose `head_commit.tree_id` is the deployed commit's own tree
- From each kept run that succeeded, it unpacks the `python-coverage` or `site-coverage` artifact that has not expired through `gh run download` into a directory named for the report under `$RUNNER_TEMP/reused`, outside the checkout, and emits the artifact's address as a workflow step output named for the report, which the `⚓ All Clear` summary links
- A suite runs again in the `🪸 Build` job wherever no report was reused, which covers:

   - A newest run that failed or has not finished, so the report of an older successful run is never read in place of it
   - A workflow a path filter skipped
   - A commit no pull request merged
   - A report past its 14 days
- The reused report arrives as a download, so it is treated as untrusted data the way GitHub Security Lab's [Keeping your GitHub Actions and workflows secure Part 4](https://securitylab.github.com/resources/github-actions-new-patterns-and-mitigations/) sets out, unpacked into a temporary directory outside the workspace and validated before use. `repo:tally -- --reused` reads only the counts in its JSON summary, each strictly as a whole number no smaller than zero and no larger than the count it is part of, so only the total pooled from those counts reaches an output, and no text from the report runs or reaches the site or the summary
- A suite that fails when it runs again fails the `🪸 Build` job, and the deploy waits on that job, so the site deploys only once each suite has passed on the deployed tree, on the merged pull request or in the workflow run itself
- The workflow's concurrency group sets `cancel-in-progress` to `false` under the default `queue: single`, so at most one workflow run is in progress and a newer pending run replaces an older one, per [GitHub's concurrency documentation](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), which keeps the newest merge deploying last
