# Contributing

***Tidemark*** compares satellite sea level against tide gauge series, and every change to it starts as an issue, then becomes a branch, then a pull request, then a line in the next release's notes. This page follows the work a teammate does from setting up to the release, each part with its steps in order and its conventions in a table, whereas `.github/README.md` opens on what *Tidemark* checks and lists the pages of the [site](https://tidemark.fyi/) that set out the rest.

---

## 🌊 How Work Flows

| **Stage** | **Where It Lives** | **What It Produces** |
|---|---|---|
| Issue | GitHub Issues, labeled, in the one open milestone | The scope, and the labels the release notes sort by |
| Branch | `N/two-or-three-terms`, cut from `main` | The commits |
| Pull request | `[N] Title`, mirroring the issue's labels, assignee, and milestone | The review, gated by `⚓ All Clear` |
| Squash merge | `main` | One commit per pull request |
| Release | GitHub Releases, drafted when the version bump merges, and published once its work is ready | The notes and the tag |

---

## 🎒 Setting Up

**[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** covers installing mise, the pinned interpreter and `uv`, and the environment, and names the free NASA Earthdata account the first fetch needs. A teammate follows it once, including the `mise doctor project` run that reports what their own machine still lacks, and then keeps the conventions below.

| **Convention** | **Rule** |
|---|---|
| Diagnostics | `mise doctor project` runs the checks that `.mise/config.toml` declares under `[doctor.checks]`, which the table on the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page lists. A step that later needs something else from the machine, such as the geoid grid the datum transform will read, adds its own check under `[doctor.checks]` in the same pull request as the code that reads it, with a `description` saying what the check confirms and a `hint` naming what fixes a failure, and `mise run docs:render` writes both into that table. No workflow runs these checks, because a runner holds no NASA Earthdata login, and a check that reaches a live service would fail a pull request whenever that service is down |
| Caches | Each checkout keeps its build and test caches under `.cache/`. Worktrees can share the package and browser downloads described below. |
| Environment | Every command runs through its mise task or `mise x --`, and `tidemark`, `prose`, and `pytest` also run bare in a shell `mise activate` set up, each of which applies the `[env]` block, so `uv` builds `.venv` from `uv.lock` on the interpreter mise pins |
| Data | Nothing under `data/` is committed, and no credential enters the repository, with the site's **[Data](https://tidemark.fyi/data/)** overview naming where each kind of data lands and, under **[The Data Directory](https://tidemark.fyi/data/#the-data-directory)**, what `mise run data:clean` keeps |
| Tasks | `mise tasks` lists every task a reader runs, `mise test`, `mise cover`, and `mise format` pass further arguments to the tool they wrap (*`mise test tests/py/sources/storage/store.py -k prepare`, `mise format -- --diff`*), and `mise verify` runs every check a pull request runs |

---

## 🛰️ Picking Up an Issue

Filing a new one in the browser starts from a template, where `Issue spec` opens on the problem and the change it needs, and `Bug` arrives already carrying the bug label.

1. Take an issue from the open milestone, named as Publishing a Release below sets out, and assign yourself.
2. Confirm the issue carries at least one label from the registry below, since the release notes sort by them.
3. Cut a branch from an up-to-date `main` named `N/two-or-three-terms` (*`12/gauge-catalog`, `31/swot-pass-finder`*), either from the issue's Development section or through `gh issue develop <N> --name <N>/<slug> --base main --repo nucapstone/tidemark`, which links the branch to the issue.
4. Build and commit on that branch, and open the pull request when `mise verify` is green. Where `main` moves ahead while the branch is open, run `git fetch origin` followed by `git merge --no-ff --no-commit origin/main`, keep both sides' changes, regenerate rendered pages with `mise run docs:render`, and pass `mise check` before committing the merge.

<!-- tidemark-labels -->

| **Label** | **Covers** |
|---|---|
| `🛰️ swot` | SWOT product access, pass geometry, and pixel selection |
| `🛟 gauges` | Tide gauge records, station catalog, and quality control |
| `🧭 model` | The elevation estimator, its uncertainty, and the fit against the gauge record |
| `🌗 analysis` | Matchup, the error budget, and the figures that show them |
| `🌐 geodesy` | Vertical datums, geoid models, and the tide and atmospheric corrections |
| `⛴️ pipeline` | Run order, caching, and the subcommands that expose the stages |
| `🐚 docs` | README, docstrings, methods writeups, and the published pages |
| `🏝️ site` | Docs-site infrastructure and theming |
| `⛵ tooling` | Packaging, dependencies, CI, and release plumbing |
| `🐟 classroom` | Work the project carries for the course rather than for the research |
| `🦞 bug` | Wrong output or a broken run, in any domain |
| `✨ discovery` | Work that ends in a finding rather than a change to the code |

<!-- /tidemark-labels -->

Labels live in `.github/settings.toml`, which `mise run gha:sync:labels` syncs to the repository and from which `mise run docs:render` writes the table above, so a label is added or renamed there, rather than in the settings page or in the table. An issue that is not finished by release day moves to the next milestone, rather than delaying the release.

### Spec and Draft Checks

`mise run drafts:lint <path>` (*or `-` on standard input*) checks an issue spec or a pull request body before it reaches GitHub, printing `clean` on a passing draft. A draft opening on YAML frontmatter is checked as a spec against the rules below beside the prose rules every draft shares:

| **Check** | **Rule** |
|---|---|
| Frontmatter | Allows only `title`, `labels`, and `depends`, where every label matches `.github/settings.toml` verbatim and each `depends` entry is an issue number or a kebab-case slug |
| Lengths | Caps a spec title at **12 words** and the lead before `### Requirements` (*or the whole body where none appears*) at **160 words**, with each code span counting as one word and fenced blocks, web addresses, and footnote definitions counting as none |
| Requirements | Keeps `### Requirements` only for three or more numbered requirements, flagging any requirement past **60 words** as a candidate for a nested list |
| Nested lists | Ends the parent lead-in on `:`, indents each child by **three spaces**, and keeps trailing periods consistent across sibling items |
| Site links | Writes every `tidemark.fyi` address as a bold link (*`**[The Tasks](https://tidemark.fyi/reproduce/tasks)**`*) outside code spans |
| Prose and paths | Rejects local-only paths (*`~/Documents/`, `~/Projects/`, `/Users/`, or untracked parent folders*), em-dashes, semicolons joining clauses, `footgun`, `namely`, and in a pull request's Key Changes section, a bullet naming only tests or Markdown pages beside a bullet naming code |

Cite only tracked paths returned by `git ls-files` and canonical documentation pages rather than GitHub `tree/` or `blob/` links, and single-quote `--title` when calling `gh` so backticks in a title are not expanded by the shell.

---

## 🧶 Committing

Every commit takes the conventional shape:

```
type(scope): concise description

- First thematic change
- Second thematic change
```

| **Part** | **Rule** |
|---|---|
| Type | `feat`, `fix`, `refactor`, `chore`, `docs`, or `test` |
| Scope | `cli`, `docs`, `build`, `tests`, or the subpackage the change lives in (*`swot`, `gauges`, `geodesy`, `matchup`, `citations`, `credentials`, `identity`, `pipeline`, `repo`, `scores`, `services`, `startup`, `storage`*) |
| Title | Lowercase after the prefix, encompassing and descriptive |
| Body | One hyphen bullet per thematic change, opening on a capitalized imperative verb unless it opens on a backticked identifier, near fifteen words counting a backticked token as one, never hand-wrapped |
| One bullet | Folds into a stronger title instead of standing alone |
| Attribution | No co-author line |

Pass the message through a single-quoted HEREDOC, because a bare `-m "..."` reads a backtick as command substitution:

```bash
git commit -m "$(cat <<'EOF'
feat(gauges): load the NERACOOS water level series into a tidy frame

- Add `load_station` reading one station's ERDDAP series into a `DataFrame`
- Cache each download under `data/gauges/` keyed by station and date range
EOF
)"
```

---

## 🪢 Opening a Pull Request

GitHub pre-fills the body from `.github/PULL_REQUEST_TEMPLATE.md`, which carries every section below apart from Implementation Notes and Files to Review, each named there in a comment, the first for the author to add where a reviewer has to know something no bullet carries and the second once the pull request has its number. The template drops its own author-only comments on submit, and `.github/CODEOWNERS` requests a review from the team.

| **Field** | **Value** |
|---|---|
| Title | `[N]` followed by the issue's title verbatim, `N` being the issue number and the backticks arriving with the title wherever the issue backticks a code token (*`[12] Build the station catalog for Maine's low-cost gauge network`*) |
| Labels | The issue's labels |
| Assignee | The author |
| Milestone | The issue's milestone |
| Merge | Squash, so `main` reads as one commit per pull request, with the branch deleted on merge |

The body runs through these sections separated by `---` dividers:

```markdown
### 🌊 Quick Summary

Two or three sentences naming what the pull request delivers.

---

### 🗺️ Key Changes

- Adds the first thematic change, naming the function, file, or task it touches

- Wires the second thematic change

---

### 🔭 Implementation Notes

Optional and usually absent, kept only for a point no Key Changes bullet can absorb.

---

### ⚓ Files to Review

- [`pyproject.toml`](https://github.com/nucapstone/tidemark/pull/15/files#diff-<SHA-256 of the path>)

---

### 🪢 Related Issues

- Closes #12
```

| **Section** | **What It Holds** |
|---|---|
| 🌊 Quick Summary | Two or three sentences naming what the pull request delivers |
| 🗺️ Key Changes | One change a reviewer or a reader of the site notices per bullet, in one present-tense sentence that stops at what changed and what a reader notices, with a blank line between bullets, and the tests and instruction-file edits that support it named inside it |
| 🔭 Implementation Notes | Optional and usually absent, kept for a point no bullet can absorb, such as a data-access constraint the reviewer has to know, since a boundary or a visible side effect folds into its bullet as a clause |
| ⚓ Files to Review | One link per file the pull request changes under `src/` and for `pyproject.toml`, each opening that file's diff on the Files tab, so a reviewer reading the package alone reaches each file in one click, and left out where the pull request changes none of them |
| 🪢 Related Issues | `Closes #N` lines and nothing else |

When GitHub generates the release notes, it reads a pull request's labels in the order `.github/release.yml` lists its categories, so a pull request carrying two labels files under the earlier category, and one carrying none files under *Other*.

---

## ⛵ Checks Every Pull Request Runs

`mise verify` runs the package and site checks locally. On every ready pull request, `🌊 Repository` runs `🖋️ Formatting` and `🦈 Audit` once. Changes to site inputs also start `🌊 Site`. Changes confined to `docs/.vitepress/`, `docs/pages/`, or `tests/site/` skip `🌊 CI`, except for rendered data, figure pages, the identity index, and `tests/site/package.json`. Those exceptions and changes elsewhere run `🌊 CI`, including the Python suite and the `🪼 Clone` check that installs everything on a fresh runner.

Each workflow ends on the `⚓ All Clear` gate, which passes only when every row of that run does. A draft pull request runs no row, and marking it ready runs each applicable workflow once on its head. A draft run has its own concurrency group, so it never cancels the run that marking the pull request ready starts.

| **Row** | **Local Alias** | **What It Checks** |
|---|---|---|
| `🪝 Lockfile` | `mise lockfile` | `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script that declares its own dependencies match their manifests, each dependency in `docs/package.json`, `docs/kit/package.json`, and `tests/site/package.json` pins an exact version, and no published advisory names a version `uv.lock`, a task script's lockfile, `docs/bun.lock`, or `.mise/config.toml` pins |
| `🖋️ Formatting` | `mise run repo:style` | Taplo validates the TOML files and oxfmt checks new and changed TypeScript files |
| `🦈 Audit` | `mise vet` | The pins, the citation and the license against the manifest, the label registry, the workflow gates, the action manifests, the summary templates, the task tree, the flags that hold every install to its lockfile, and every region and file `docs:render` writes from the declaration it mirrors, each check a class under `src/tidemark/tooling/repo/` |
| `🪻 Prose` | `mise lint` | The formatter reports no rewrite and no lint finding, each one an annotation on the pull request |
| `🤿 Suite` | `mise cover` | The test suite passes under coverage, and the project total stays at or above the **95%** that `fail_under` sets in `pyproject.toml`, with the HTML report attached to the run as `python-coverage` |
| `🗝️ Workflows` | `mise run gha:lint` | zizmor reports no finding in a workflow or in the composite action under `.github/`, each one an annotation on the pull request |
| `🪼 Clone` | | The [setup script](https://tidemark.fyi/reproduce/clone#the-setup-script) installs `mise`, the pinned tools, and the environment on a fresh checkout without a cache. Two tests check command-line help and the installed version |
| `🪚 Build` | `mise build` | VitePress builds every page under `docs/`, failing on a link between pages that leads nowhere or on a `docs/.vitepress/lib/rendered/bundled.json` differing from the packages the bundle's modules and assets name, with their licenses and copyright lines |
| `🧽 Lint` | `mise run site:lint` | Oxlint reports no finding in the site's TypeScript or in the Tailwind classes it sets, and Stylelint reports no problem in the site's stylesheets |
| `🚩 Types` | `mise typecheck` | `tsc` reports no type error in the site's TypeScript |
| `🥽 Vitest` | `mise run site:cover` | The site's suite passes under coverage, which stays at or above **95%** on statements, branches, functions, and lines, with the HTML report attached to the run as `site-coverage` |
| `🪣 Cruft` | `mise scour` | knip reports no unused file, export, or dependency in the site, and no import cycle |
| `⛓️ Links` | `mise linkcheck` | Every link, asset, and heading fragment in the built site names a file or a heading the build wrote |
| `🪟 Served` | `mise proof` | Every mark a page in the built site carries has a rule in the sheet served beside it, that sheet sets the drawings' colors again under the dark class, no query on the reader's color scheme paints a drawing's mark, no page reaches a drawing through an image, a page carries a drawing inside the prose container the sheet sizes it in, and the built utilities and every style a page sets read each length, time, opacity, curve, and color from a declared value, a length placing or sizing a box and an opacity in a style aside |
| `☀️ Access: Light`, `🌙 Access: Dark` | `mise axe` | `axe-core` reports no violation on any page of the built site under either color scheme, each row checking every page under the scheme it names, each violation an annotation on the page's Markdown source |
| `🪨 Ballast` | `mise weigh` | The theme chunk, the CSS, the sheet KaTeX ships, the entry every page loads, and each page's first load each stay within the budget `docs/.vitepress/config/size-limit.ts` sets for it just above what the build weighs, brotlied, and each visual's data within the budget it sets, gzipped |
| `⚓ All Clear` | | The gate that writes each workflow run's summary and fails when any of its rows failed |

After editing `pyproject.toml`, `.mise/config.toml`, or `docs/package.json`, run `mise relock` so the matching lockfile lands in the same change, because the `🪝 Lockfile` row fails the pull request otherwise. A dependency lands in `pyproject.toml` as a bare name in its alphabetical position, since `uv.lock` carries the resolved version, whereas one lands in `docs/package.json` at an exact version, as `bun add --exact` writes it, since the `🪝 Lockfile` row names each one whose version is a range or a tag.

Moving a pin to its newest release starts from `mise lift`, which prints every pin behind one, then `mise lift -- --try` lifts them all in a scratch clone and runs `mise verify` there, and `mise lift -- --write` writes the lift and relocks, as **[The Tasks](https://tidemark.fyi/reproduce/tasks#locks)** sets out.

On Linux and Apple silicon Macs, run `mise x -- hk check` to check formatting or `mise x -- hk install --mise` to enable the pre-commit hook. The installed hook runs through mise so Git uses the pinned hk executable and the checkout’s hk and Pkl caches even without shell activation. On Intel Macs, run `mise run repo:style` to check formatting without hk. TypeScript changes are measured from the merge base with `origin/main`, or from `HEAD` in a checkout without that remote branch.

Locally, `mise run site:lint` runs `repo:style` before Oxlint and Stylelint. In CI, the `🖋️ Formatting` job runs `repo:style` separately so that each changed TypeScript file is checked once.

Bun and uv reuse downloads across checkouts through their default caches. Frozen installs give each checkout its own `node_modules` and `.venv`. Each checkout also keeps its own Vitest module cache and site output. Run `mise axe` with Chrome or Chromium installed, or set `AGENT_BROWSER_EXECUTABLE_PATH` to the executable. Each run starts an isolated, muted `agent-browser` session. On Ubuntu, the workflow verifies the pinned Chrome for Testing archive before unpacking it.

`mise proof` checks the served pages on each run. The build runs again when a source changes, the commit advances, or a page goes missing. A CI job that downloads a built site sets `SITE_BUILT` to check its commit, file names, and file sizes before using it.

Mise pins `agent-browser` in `.mise/config.toml`. Bun installs the site's JavaScript packages from `docs/bun.lock`. Tasks run package commands from `docs/node_modules/.bin`, so missing dependencies fail the task. The `🦈 Audit` row rejects `bunx` because it can download an unpinned release.

Every row above but `🪼 Clone` begins by installing the pinned tools and then building the environment from `uv.lock`, which takes a few seconds on each row. GitHub Actions can keep those downloads in a cache between workflow runs, but a workflow run restores only a cache that its own branch or `main` saved. A cache saved by one pull request would therefore never be restored by another.

The `🌊 Warm` workflow saves the caches on `main` instead. It runs after a merge that changes the setup action under `.github/actions/`, the workflow itself, the tool pins in `.mise/config.toml`, their checksums in `.mise/mise.lock`, `docs/bun.lock`, or `uv.lock`. It saves the tool subsets, Bun packages, Chrome for Testing, and the wheels uv built from source. Every later pull request restores only the copies its rows read, without saving anything of its own.

---

## 🏝️ Previewing the Site

No branch gets a deployed preview. The `🌊 Pages` workflow builds and deploys hermetically on a push to `main`, and the `github-pages` environment accepts a deployment from `main` alone, so a workflow run dispatched from a branch builds the site and then stops at the deploy job. A reviewer who wants to see a change before it merges reads it locally.

| **Command** | **What It Gives You** |
|---|---|
| `mise serve` | *The site at the address it prints, reloading each page as the file behind it is edited* |
| `mise build` | *The same build the deploy runs, written to `docs/.vitepress/dist`* |
| `mise linkcheck` | *Every link, asset, and heading fragment in that build checked against the files it wrote* |

The dev server reads the pages under `docs/pages/` directly, so a page shows its edit without a rebuild, whereas `mise build` is what proves the build the workflow will publish. Run `mise build` before asking for review on a change to the theme or the configuration, since the dev server resolves a few things a production build does not.

---

## 🌕 Publishing a Release

A release carries whatever merged since the last one and is published once that work is ready, never on a set date, so no milestone carries a due date. `[project].version` in `pyproject.toml` names the release throughout development and at publication. The version bump merges ahead of the milestone's work, so the draft for the release exists before the first of its changes lands, and its notes list each pull request as it merges.

1. Take the bump issue from the open milestone, titled for the version it moves to, and create its branch from the issue's Development section or through `gh issue develop <N> --base main --name <N>/version-bump`, which links the pull request to the issue so its merge closes it (*`63/version-bump`*).
2. Run `mise bump`, then `mise verify`. `mise bump` moves `[project].version` in `pyproject.toml` to the next minor release (*`2.0.0` to `2.1.0`*) and writes the same version into `uv.lock`. Use `mise bump -- --major` for a major release or `mise bump -- --patch` for a patch.
3. Commit the bump as `chore(build): bump version to <version>`, open the pull request under the issue's title with the `⛵ tooling` label and the fixed body below (*with `<version>` replaced by the new release version*), and squash-merge it ahead of every other pull request of the release. Every merge to `main` then fires the `🌊 Draft` workflow, which creates or refreshes the draft release for `[project].version`.

   ```markdown
   ### 🌊 Quick Summary

   Bumps the package to `<version>`, so the merge creates the `<version>` draft and each later merge refreshes its notes until publishing lands the tag.

   ---

   ### 🗺️ Key Changes

   - Moves `[project].version` in `pyproject.toml` to `<version>` through `mise bump`, which writes the same version into `uv.lock`
   ```

4. Bring the data up to date first, since a release pins its data layers in `data.toml` on `main`. `mise run data:update -- --issue <N>`, run from the worktree of the open issue the update serves, on its `<N>/<slug>` branch that `gh issue develop` links to it or its open pull request comes from, fetches every source, rebuilds each shipped table that differs from the store, packs again each tar whose files changed and pins the OCI snapshot in `src/tidemark/sources/swot/manifests/data.toml`, renders the pages and runs the tests drawn from a rebuilt table, recording again the values the data tests pin, and carries what changed to a draft pull request closing that issue, with its labels and milestone, which runs no CI until it is marked ready. It is the check that a commit's data match what the sources serve, so a release follows an update run on the commit it publishes.
5. On release day, `mise release` runs the resumable, head-pinned state machine under `.cache/release/<version>/` (`INIT -> PREFLIGHT -> STAGE -> PROVE -> REVIEW -> ATTACH -> PUBLISH -> ROLLOVER -> DONE`). It verifies `pyproject.toml`, milestone, single draft, `data.toml`, `licenses.toml`, carry-forward `journal.json` dispositions (`--defer-open`, `--waive <id> --reason <text>`), and that the registry holds every archived snapshot `data.toml` pins, overlaps polling `🌊 CI`, `🌊 Draft`, and `🌊 Pages` `build` completion with unified empty-Hamilton verification and GHCR snapshot push, verifies staged replay parity via `tidemark replay --from <staging> --check`, pauses at explicit `REVIEW` (`--approve-notes`) and `PUBLISH` (interactive confirmation or `--publish`; `--yes` alone never publishes) checkpoints, anchors the published release via GitHub Immutable Releases and Sigstore verification, rolls open milestone items over via batched GraphQL, opens the pull request below, and closes the released milestone.

   `--next <version>` names the version that follows. A run at a terminal without it asks, offering the next patch, and a run elsewhere takes the next minor. A version that is not above the one releasing, or that already has a release or a tag, is refused before anything publishes.

   Once the tag is read back, the rollover files the issue *Bump the package to `<next version>`*, assigned to whoever runs it, unless one already carries that title. It commits the bump to `<N>/version-bump`, beside the published release's entry in `releases.json`, which the site reads for each release's date and size, and opens a draft pull request closing the issue. Where the branch starts from a `main` that already declares the next version, it carries the entry alone, and where `main` also holds the entry, the rollover files no issue and opens no pull request. The pull request waits for a review and is merged by hand. A rerun keeps the issue, branch, and pull request an earlier run made, committing on top of whatever the branch holds. A run that fails after publishing names what is still owed (*the version bump, the `releases.json` entry, or the milestone rollover*) and the command that finishes it, and `--dry-run` names each write without sending any.

   Publishing checks that the registry serves every pinned snapshot without credentials. While the GHCR data package is still private for `2.0.0`, `mise release -- --allow-private` reads it with `GITHUB_TOKEN` or the token `gh` holds. The flag applies to `2.0.0` alone, so pass it again on each rerun until the release is published, and have an organization administrator change the package to Public, since a replay of the release reads it without credentials.

A fix merged after the bump ships in that release, because the version on `main` already names that release from the moment the bump merges.

| **Item** | **Convention** |
|---|---|
| Bump | `mise bump`, merged ahead of every other pull request of the release |
| Version | `[project].version` and the release tag both use `<major>.<minor>.<patch>` without a `v` prefix |
| Pull request | `[N]` and the bump issue's title, labeled `⛵ tooling` |
| Tag | Landed by publishing the draft, never pushed by hand, and kept by the tag ruleset from moving or being deleted |
| Milestone | Named for the minor line (*`0.2`*) or for a patch release (*`1.0.1`*), one open at a time, with no due date |
| Release | Titled with the bare version and published as an immutable GitHub Release carrying `site.tar`, `NOTICE.md`, and any declared `talk-*.webm` media beside the OCI data snapshot pushed to GHCR |

---

## 🤿 Testing

Tests live under `tests/` and run through `mise test`, with the suite under coverage through `mise cover`. The kinds of test the repository runs, and where each lives:

| **Kind** | **Tool** | **Where It Lives** |
|---|---|---|
| Unit | `pytest`, one test per behavior, with `pytest.mark.parametrize` carrying its cases, each with a readable id and drawn from the package's own declarations wherever one exists, in place of a loop inside the test so a failure names the case that broke | *`tests/py/<group>/<subpackage>/<module>.py`, mirroring `src/tidemark/` so each subpackage holds one module per module under test, with the task tests under `tests/py/tasks/`, `tests/py/project/layout.py` pinning how the package lays its files out, and `tests/py/project/isolation.py` pinning that no test reads the developer's shell variables or home directory, or opens a connection outside the `network` mark* |
| Snapshot | syrupy, reviewed as a diff when the output changes | *`tests/py/<group>/<subpackage>/fixtures/<module>/`, holding the CLI help text and the commands or the output a task test pins, as plain files* |
| Network | `pytest` against NASA Earthdata, the NERACOOS ERDDAP, the NOAA CO-OPS API, and the USGS Water Data API | *Marked `network`, run alone with `mise test -- -m network` before a release, and deselected from every other run* |
| End-to-end | The install from a fresh clone, and the pipeline tasks after it | *The `🪼 Clone` row on every pull request `🌊 CI` runs on, and the data tasks **[The Tasks](https://tidemark.fyi/reproduce/tasks#data)** names and `tidemark run`, before a release* |
| Regression | Vitest's file snapshots | *Each drawing under `docs/pages/figures/`, which the site suite compares against what its module draws, and `mise draw` rewrites* |

| **Piece** | **Purpose** |
|---|---|
| `invoke` runner | Runs `tidemark` with the given tokens through one captured console per stream, so a test reads the line the command returned apart from the message it wrote. A test imports it from `tests/py/common/cli.py` |
| `answering` fixture | Points a record's session at a stand-in that answers with each response it was given, and records every call, so a test exercises the real request path offline |
| `data` fixture | Returns a `Store` rooted at a temporary directory, so a test fills a data root of its own |
| `environment` fixture | Clears every shell variable that would let the machine change a result, each named once in the `Withheld` record in `tests/py/common/isolation.py` under the group whose docstring says what it holds, for the whole run through the autouse `isolated` fixture and again for each test, then points `HOME` at an empty directory the test owns |
| `shipped` fixture | Points every read and write of `stations.parquet` at a copy inside a temporary directory, so a test rebuilds the catalog without touching the table the package ships |
| `network` mark | A test that reaches a live service |
| `slow` mark | A test that runs longer than a few seconds, so a fast local run deselects it |
| Socket guard | `--disable-socket` stops every test from opening a network connection, and a test carrying the `network` mark can reach a live service again through pytest-socket's `enable_socket` mark |
| Workers | pytest-xdist runs `mise test` and `mise cover` on one worker per core, each test module whole on one worker, while every worker shuffles from the one seed the run prints. A run naming the paths it tests (*`mise test tests/py/tooling/cli/app.py`*) runs in one process unless `-n` names a count of workers, and `mise test -- -n 0` runs the whole suite in one process, which a snapshot update needs |
| Coverage | `pytest-cov` measures the suite in the `🤿 Suite` row, and the `🌊 Pages` workflow pools its total with the site suite's, and publishes it for the README's badge after each merge, its summary linking both HTML reports and the recent totals |

A task under `.mise/tasks/` runs in CI on every pull request and sits outside coverage, so its tests pin what a workflow run cannot show, such as what the task decides from its inputs and the verdict each workflow gate exits with. Any further logic a task needs moves into `src/tidemark/`, where coverage measures it, the way the audit's checks sit in `tidemark.tooling.repo` with their cases under `tests/py/tooling/repo/`.

A change carries its tests in the same pull request as the code, and a figure a change produces is committed under `docs/pages/figures/`, which the repository view and the published site both render.

---

## 🪻 Code Style

- `mise format` rewrites the Python source to the house style, and `mise lint` reports every rewrite the formatter would make and every lint finding, so a finding is cleared by giving the source a shape that needs no `# prose:` directive. Where no shape clears it, a spec filed on `prose` covers the case, and the narrowest directive stands with that issue's URL beside it until the fix ships, whereas an escape the formatter documents outside a comment (*a positional-only `/`, a rule facet, a `[[tool.prose.overrides]]` entry*) is no suppression and a single-use binding is no defect.
- Every module and function opens with a multi-line docstring whose first sentence opens on the verb of the operation, and a `#` comment lands only where a line makes a non-default choice.
- The only `__init__.py` is `src/tidemark/tooling/cli/__init__.py`, which has to be a package at import time so it can hold the app the entry point names, and every other directory becomes a package the moment its first module lands, because `src/tidemark` is a namespace package.
- A function takes type hints on its signature, with built-in generics (*`list[int]`, `dict[str, float]`*) over the `typing` equivalents.
- polars and numpy are expressed over whole columns rather than walked a row at a time, a column is rewritten through `with_columns`, and randomness takes an explicit seed through `numpy.random.default_rng`.
- A hand-rolled loop, transform, or metric is checked against what polars, numpy, xarray, and pyproj already expose before it lands.
- A setting the analysis depends on (*the collection each pass comes from, the file each pass is read from, the distance around a gauge within which a fetch keeps a measurement*) is written once as a field of `PipelineConfig` in `src/tidemark/analysis/pipeline/config.py`, with a default and a docstring naming where that default comes from. It can then be changed for a single run with the flag cyclopts renders for that field, such as `--collection-variant`, or for every run with a `[tool.tidemark]` table.
- No notebook enters the repository, so prototyping happens in a scratch file that is never committed, and the answer lands as a function under `src/tidemark/`.
- Nothing under `data/` and no credential enters the repository.

---

## 📚 Citing a Study

When a sentence in an issue, a pull request, a comment, the README, or a page under `docs/` rests on a published study, it gets a footnote named after that study's key in `src/tidemark/site/citations/tables/references.bib`. Neither renderer shows the key itself, so two branches adding citations to one page never give a single label to two different studies. The published site also names the address of each note for its key (*`#footnote-lichtman2025`*), rather than its number, so a link to a note still reaches it after another citation is added above it. The footnote marker goes right after the claim, and its definition, written once per page, is the full citation:

```markdown
Against the water level gauges around the Severn Estuary, SWOT's water levels showed a root mean square difference of 0.14 m[^lichtman2025].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
```

A tracked Markdown file carries the marker alone, because `mise run docs:render` writes the definition of every study the file cites from that study's entry. The task writes the definitions at the end of the file in the order the claims first cite each study, which keeps the source reading the way the page does, and the `🦈 Audit` row fails a pull request where a definition has drifted from its entry. A label in the form of a key (*lowercase letters and four digits, with an optional letter after them, such as `lichtman2025`*) must name an entry in `src/tidemark/site/citations/tables/references.bib`, or the task fails, whereas any other label (*`[^note]`*) stays as it is written. An issue, a pull request, or a comment takes the definitions `mise run docs:cite -- <key>...` prints, one per key, because GitHub shows a marker with no definition as its bare label, and `mise run docs:cite -- --check` holds every entry carrying a DOI to the citation the [DOI resolver](https://support.datacite.org/docs/datacite-content-resolver) answers as CSL-JSON, printing each field that differs. It compares a study's title, journal, year, volume, issue, first author, and count of authors, leaving out the pages for the reason step 5 below gives.

The citation takes each part from the study's BibTeX entry:

| **Part** | **Form** |
|---|---|
| Authors | `Surname` for one author, `Surname & Surname` for two, or `Surname et al.` for three or more |
| Year | The year, followed by a period |
| Title | Title case inside double quotes, followed by a period, unless the title ends in its own question mark or exclamation mark |
| Journal | Italics, with `Volume(Issue): Pages` or the article number, leaving out `(Issue)` where the entry has no `number` and `: Pages` where the journal numbers neither, and writing a range of pages or of issues with an en dash (*`393–402` for the entry's `393--402`*), because GitHub and the published site both show two hyphens as they are |
| Link | The DOI inside angle brackets, `<https://doi.org/…>`, which GitHub and the published site both turn into a link, as each does for a bare URL |

A study is added to `src/tidemark/site/citations/tables/references.bib` only after someone on the team has read it in full and found that it can guide the method:

1. Request the study's BibTeX from Crossref with `curl -sL -H "Accept: application/x-bibtex" https://doi.org/<doi>`.
2. Save the entry in its alphabetical place under the key `<surname><year>`, built from the first author's surname in lowercase letters with accents, spaces, and punctuation removed (*`gomezenri2026` for Gómez-Enri*). A second study by the same first author in the same year adds a `b` to its key, and the key already in the file stays as it is, since issues, pull requests, and pages already cite it.
3. Keep only the `author`, `title`, `journal`, `year`, `volume`, `number`, `pages`, and `doi` fields, written the way the entries already there write them.
4. Write the title in title case, since Crossref returns some titles in sentence case.
5. Take the page range or article number from the paper itself, where the journal numbers one, since Crossref leaves `pages` out for some journals and gives the article's page count instead of its number for others.
6. Add an `annote` explaining what the study did, how similar it is to *Tidemark*, and how much it can guide our method.
7. Add a `priority` marking how strongly the study should shape the method, using the three values the JabRef reference manager defines for that field, `prio1` for high, `prio2` for medium, and `prio3` for low.

### Citing a Data Product

A table, a drawing, or a chart showing data a product supplies cites that product the same way, through a footnote named for its `@dataset` entry in `src/tidemark/site/citations/tables/references.bib`, which `mise run docs:render` defines and `mise run docs:cite` prints as it does a study's. The command panel's list of studies leaves the data products out.

```markdown
The map below sets every gauge the catalog keeps on a coast cut from the provinces' boundary file Statistics Canada publishes[^statcan2021].

[^statcan2021]: Statistics Canada 2021. "Provinces/Territories, Cartographic Boundary File, 2021 Census." <https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000b21a_e.zip>.
```

The citation takes each part from the product's entry:

| **Part** | **Form** |
|---|---|
| Producers | Each organization written whole, joined as a study's authors are |
| Year | The year, followed by a period |
| Title | Inside double quotes, followed by a period, as a study's |
| Version | `Version 3.` where the entry holds a `version` |
| Publisher | Italics, followed by a period, where the entry holds a `publisher`, the one who publishes a product someone else produces |
| Link | The DOI, or else the `url`, inside angle brackets as a study's DOI and followed by a period |

A product is added once a page shows its data:

1. Read the citation of a product carrying a DOI from the resolver as CSL-JSON with `curl -sL -H "Accept: application/vnd.citationstyles.csl+json" https://doi.org/<doi>`, since its BibTeX comes back as `@misc` and drops the version, and take each other product's from the publisher's own page.
2. Save the entry in its alphabetical place under the key `<name><year>`, built from the first producer's short name (*`statcan2021`, `aviso2024`*).
3. Keep only the `author`, `title`, `version`, `publisher`, and `year` fields, beside the `doi`, or else the `url` the project reads the product from, or the publisher's own page for it where the project reads it from more than one address or reads none of it. Write each producer in a second pair of braces, so its name reads whole (*`{{U.S. Census Bureau}}`*).
4. Add the product to `src/tidemark/site/citations/tables/licenses.toml` under the entry's key, giving its terms, what they permit, the release assets and files it reaches, and an `acknowledgment` holding what the terms ask work using the product to carry, word for word where the terms word one and worded from what they ask acknowledged where they word none, naming any change the project makes to the data, and none where the terms ask for none. `mise run docs:render` writes the acknowledgment once on the site, into **[Credits](https://tidemark.fyi/data/#credits)** on the Data overview, and `tidemark pack` writes it into the release's `NOTICE.md`, the one file of a release holding its credits.
5. Add a `shorthand`, the producer and the publisher as a caption shows them (*`AVISO/DUACS, CNES`*).
6. Add an `annote` saying what the project reads from the product.

A drawing in `FIGURES` names the key of each product it draws as its `cites`, which `mise draw` writes onto the committed file and `mise run docs:render` reads to write the caption beneath each page embedding it, each marker ahead of its `shorthand`. Each of those products also lists the drawing under its `files` in `src/tidemark/site/citations/tables/licenses.toml`, which the `🦈 Audit` row holds to the `cites`. `mise run docs:cite -- --check` compares a product's title, year, and producers, beside its version and publisher wherever the entry and the resolver both hold one, and the `🦈 Audit` row fails a pull request where the station catalog's `operator` column names an operator no product's entry holds among its producers or as its `shorthand`.

---

## ⛴️ The Command Line

`tidemark` is a [cyclopts](https://cyclopts.readthedocs.io/) app declared in `src/tidemark/tooling/cli/__init__.py`, and every operation a reader runs lands as a subcommand in its own module under `cli/`:

| **Rule** | **Shape** |
|---|---|
| Registration | A typed function the app registers by calling the decorator as a function (*`app.command(catalog)`*), whose docstring is its help text, so a subcommand module carries no decorator and stays importable on its own |
| Name | A single lowercase verb naming the operation (*`tidemark catalog`, `tidemark run`*), taking a noun argument where the verb has one (*`tidemark run targets`*) |
| Parameters | Typed, with defaults, so the help lists each one with its type and the tokens it accepts |
| Help | `--help` on the app and on every subcommand, and `--version` from the package metadata |
| Examples | The docstring closes on an `Examples:` section, each example a sentence ending on a colon above a fenced `bash` block, which `--help` leaves out, and **[The Command Line](https://tidemark.fyi/reproduce/commands)** sets beneath the subcommand's options |
| Reference | **[The Command Line](https://tidemark.fyi/reproduce/commands)** carries a section per subcommand rendered from that docstring and from the file of the task that runs it, which `mise run docs:render` brings forward, and the `🦈 Audit` row gates against drift |
