# Contributing

***Tidemark*** compares satellite sea level against tide gauge series, and every change to it starts as an issue, then becomes a branch, then a pull request, then a line in that week's release notes. This page follows the work a teammate does from setting up to the weekly release, each part with its steps in order and its conventions in a table, whereas `.github/README.md` opens on what *Tidemark* checks and lists the pages of the [site](https://tidemark.fyi/) that set out the rest.

---

## 🌊 How Work Flows

| **Stage** | **Where It Lives** | **What It Produces** |
|---|---|---|
| Issue | GitHub Issues, labeled, in the one open milestone | The scope, and the labels the release notes sort by |
| Branch | `N/two-or-three-terms`, cut from `main` | The commits |
| Pull request | `[N] Title`, mirroring the issue's labels, assignee, and milestone | The review, gated by `🌊 CI` |
| Squash merge | `main` | One commit per pull request |
| Release | GitHub Releases, drafted when the week's version bump merges, and published once a week | The notes and the tag |

---

## 🎒 Setting Up

**[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** covers installing mise, the pinned interpreter and `uv`, and the environment, and names the free NASA Earthdata account the first fetch needs. A teammate follows it once, including the `mise doctor project` run that reports what their own machine still lacks, and then keeps the conventions below.

| **Convention** | **Rule** |
|---|---|
| Diagnostics | `mise doctor project` runs the checks that `.mise/config.toml` declares under `[doctor.checks]`, which the table on the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page lists. A step that later needs something else from the machine, such as the geoid grid the datum transform will read, adds its own check under `[doctor.checks]` in the same pull request as the code that reads it, with a `description` saying what the check confirms and a `hint` naming what fixes a failure, and `mise run docs:render` writes both into that table. No workflow runs these checks, because a runner holds no NASA Earthdata login, and a check that reaches a live service would fail a pull request whenever that service is down |
| Caches | Every tool writes under `.cache/<tool>/`, which is gitignored, so every cache sits under that one directory, covering `.cache/pytest`, `.cache/coverage`, `.cache/prose`, `.cache/pycache`, `.cache/hamilton`, `.cache/hatch`, `.cache/node`, and `.cache/ledger` for the package, and `.cache/bun`, `.cache/vitepress`, and `.cache/vitest` for the site |
| Environment | Every command runs through its mise task or `mise x --`, and `tidemark`, `prose`, and `pytest` also run bare in a shell `mise activate` set up, each of which applies the `[env]` block, so `uv` builds `.venv` from `uv.lock` on the interpreter mise pins |
| Data | Nothing under `data/` is committed, and no credential enters the repository, with the site's **[Data](https://tidemark.fyi/data/)** overview naming where each kind of data lands and, under **[The Data Directory](https://tidemark.fyi/data/#the-data-directory)**, what `mise run data:clean` keeps |
| Agent tooling | `.claude/` is tracked, so a clone carries the project instructions, the skills, the review agent the unattended build launches, and the hook modules that check each editing tool call. A plain clone provisions nothing further for them, in that `uv sync` installs the parsing libraries they read as part of the dev group, `[tool.pytest].pythonpath` reaches them without an install, and `mise test` and `mise lint` cover them beside the rest of the tree. A bare clone takes one step more, `mise run workspace:link`, per `.claude/docs/git-workflow.md` → Setting Up the Bare Clone, which links what a session reads from a worktree's `.claude/` into the directory holding every worktree, and the `workspace` check reports when nothing is linked there or when the worktree it named is gone |
| Tasks | `mise tasks` lists every task a reader runs, `mise test`, `mise cover`, and `mise format` pass further arguments to the tool they wrap (*`mise test tests/storage/store.py -k prepare`, `mise format -- --diff`*), and `mise verify` runs every check a pull request runs |

---

## 🛰️ Picking Up an Issue

Filing a new one in the browser starts from a template, where `Issue spec` opens on the problem and the change it needs, and `Bug` arrives already carrying the bug label.

1. Take an issue from the open milestone, named as Releasing Every Week below sets out, and assign yourself.
2. Confirm the issue carries at least one label from the registry below, since the release notes sort by them.
3. Cut a branch from an up-to-date `main` named `N/two-or-three-terms` (*`12/gauge-catalog`, `31/swot-pass-finder`*).
4. Build and commit on that branch, and open the pull request when `mise verify` is green.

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

Labels live in `.github/labels.toml`, which `mise run gha:sync:labels` syncs to the repository and from which `mise run docs:render` writes the table above, so a label is added or renamed there, rather than in the settings page or in the table. An issue that is not finished by release day moves to the next milestone, rather than delaying the release.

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
| Scope | `cli`, `docs`, `build`, `tests`, or the subpackage the change lives in (*`swot`, `gauges`, `geodesy`, `matchup`, `citations`, `credentials`, `identity`, `pipeline`, `repo`, `services`, `startup`, `storage`*) |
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

`mise verify` runs locally the same checks a pull request runs, one row apiece, split across `🌊 CI` for the package and `🌊 Site` for the frontend. Each workflow ends on the `⚓ All Clear` gate the branch ruleset requires, which passes only when every row of that run does. Each also carries the path filter its own rows read, so a pull request touching only the site's pages or its `docs/.vitepress/` folder, the identity page aside, starts no `🌊 CI` workflow run, and one touching nothing the site reads starts no `🌊 Site` workflow run, while every pull request still fires one of the two.

| **Row** | **Local Alias** | **What It Checks** |
|---|---|---|
| `🪝 Lockfile` | `mise lockfile` | `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script that declares its own dependencies match their manifests, and no published advisory names a version `uv.lock`, a task script's lockfile, or `docs/bun.lock` pins |
| `🦈 Audit` | `mise audit` | The pins, the citation and the license against the manifest, the label registry, the workflow gates, the action manifests, the summary templates, the task tree, the flags that hold every install to its lockfile, and every region and file `docs:render` writes from the declaration it mirrors, each check a class under `src/tidemark/repo/` |
| `🪻 Prose` | `mise lint` | The formatter reports no rewrite and no lint finding, each one an annotation on the pull request |
| `🤿 Suite` | `mise cover` | The test suite passes under coverage, and the project total stays at or above the **95%** that `fail_under` sets in `pyproject.toml`, with the HTML report attached to the run as `python-coverage` |
| `🗝️ Workflows` | `mise run gha:lint` | zizmor reports no finding in a workflow or in the composite action under `.github/`, each one an annotation on the pull request |
| `🪚 Build` | `mise build` | VitePress builds every page under `docs/`, failing on a link between pages that leads nowhere |
| `🧽 Lint` | `mise run site:lint` | Oxlint reports no finding in the site's TypeScript or in the Tailwind classes it sets, and Stylelint reports no problem in the site's stylesheets beyond the baseline `docs/.vitepress/config/stylelint-suppressions.json` holds where the branch leaves `main`, which shrinks as the sheets do and never grows |
| `🚩 Types` | `mise typecheck` | `tsc` reports no type error in the site's TypeScript |
| `🥽 Vitest` | `mise run site:cover` | The site's suite passes under coverage, which stays at or above **95%** on statements, branches, functions, and lines, with the HTML report attached to the run as `site-coverage` |
| `🪣 Cruft` | `mise scour` | knip reports no unused file, export, or dependency in the site, and no import cycle |
| `⛓️ Links` | `mise linkcheck` | Every link, asset, and heading fragment in the built site names a file or a heading the build wrote |
| `🪟 Served` | `mise proof` | Every mark a page in the built site carries has a rule in the sheet served beside it, that sheet sets the drawings' colors again under the dark class, no query on the reader's color scheme paints a drawing's mark, no page reaches a drawing through an image, a page carries a drawing inside the prose container the sheet sizes it in, and the built utilities and every style a page sets read each length, time, opacity, curve, and color from a declared value, a length placing or sizing a box and an opacity in a style aside |
| `🛟 Access` | `mise axe` | `axe-core` reports no violation on any page of the built site under either color scheme, each one an annotation on the page's Markdown source |
| `🪨 Ballast` | `mise weigh` | The built site's JavaScript, the theme chunk every page loads, and the CSS each stay within the budget `docs/.vitepress/config/.size-limit.json` sets for it, and each visual's data within the gzipped budget `docs/.vitepress/config/size-limit.ts` sets |
| `⚓ All Clear` | | The gate both `🌊 CI` and `🌊 Site` end on, writing that workflow run's summary and failing when any of its rows failed |

After editing `pyproject.toml`, `.mise/config.toml`, or `docs/package.json`, run `mise relock` so the matching lockfile lands in the same change, because the `🪝 Lockfile` row fails the pull request otherwise. A dependency lands in `pyproject.toml` as a bare name in its alphabetical position, since `uv.lock` carries the resolved version, whereas one lands in `docs/package.json` at an exact version, which `docs/bunfig.toml` sets as Bun's default.

Moving a pin to its newest release starts from `mise lift`, which prints every pin behind one, then `mise lift -- --try` lifts them all in a scratch clone and runs `mise verify` there, and `mise lift -- --write` writes the lift and relocks, as **[The Tasks](https://tidemark.fyi/reproduce/tasks#locks)** sets out.

The site's tools install only from `docs/bun.lock`. Every site task runs its tool from `docs/node_modules/.bin`, so a tool the lockfile lacks stops the task with an error, rather than being downloaded at its newest release, and the `🦈 Audit` row fails a task that runs `bunx` instead.

Every row above begins by installing the pinned tools and then building the environment from `uv.lock`, which takes a few seconds on each row. GitHub Actions can keep those downloads in a cache between workflow runs, but a workflow run restores only a cache that its own branch or `main` saved. A cache saved by one pull request would therefore never be restored by another.

The `🌊 Warm` workflow saves the caches on `main` instead. It runs after a merge that changes the setup action under `.github/actions/`, the workflow itself, the tool pins in `.mise/config.toml`, their checksums in `.mise/mise.lock`, or `docs/bun.lock`. Each workflow run installs the tools and the site's packages, and then saves them, beside one smaller copy of the tools for the package's rows and one for the site's. The Python packages are not cached, because uv downloads pre-built wheels about as fast as a cache restores them. Every later pull request restores only the copies its rows read, without saving anything of its own.

### 🛳️ The Shipyard

Every job of every workflow runs on GitHub's `ubuntu-26.04` image until the repository variable `SHIPYARD` reads `true`, which an admin sets with `gh variable set SHIPYARD --body true`. From then on GitHub hands each job to a runner a teammate's machine mints for it under the `shipyard` label, and bills no minutes for it, so a pull request's checks, and a merge's site, release draft, and caches, all run there. `🌊 Pages`, `🌊 Draft`, and `🌊 Warm` route there as well, since each runs `main`'s own code and the token a single-use runner holds lasts only as long as its job. While the variable reads `true`, a job waits in the queue until some machine serves one.

The one setup step is `mise run shipyard:install`, run once from any checkout of the clone. It turns on the pre-push hook at `.githooks/pre-push` for every checkout of the clone, so each push from the machine starts `shipyard:serve` in the background from the checkout pushing, which writes what it prints to that checkout's `.cache/shipyard/serve.log`. The push prints one line saying whether it started a serve or which checkout already serves. A serve takes at once the jobs of every run its own user started, and any other job once it has waited 2 minutes, so the machine that pushed serves its own checks first, and it stops once it has had nothing of its own to serve for 30 minutes. Between jobs it only polls GitHub, holding the machine neither awake nor busy.

| **Task** | **What It Does** |
|---|---|
| `mise run shipyard:install` | *Installs the shipyard's own tools on macOS, checks the machine through `mise doctor project`, then turns the pre-push hook on, refusing where the clone already sends its hooks to another folder, and removes the login service an earlier install registered* |
| `mise run shipyard:uninstall` | *Turns the pre-push hook off and removes that login service* |
| `mise run shipyard:serve` | *Polls the repository every 15 seconds and mints a [just-in-time runner](https://docs.github.com/en/actions/reference/security/secure-use#using-just-in-time-runners) for each job it takes, as many at once as one push queues jobs, or as `--runners` or `SHIPYARD_RUNNERS` names, each taking its job in a fresh [Podman](https://podman.io/) container of the image it builds on [GitHub's runner image](https://github.com/actions/runner/pkgs/container/actions-runner) with a C compiler, `zstd`, the libraries Chromium links against, and the DejaVu fonts added, a container that holds nothing of the machine's and that is removed once its job ends, and stops once it has had nothing of its own to serve for 30 minutes, whether a push or a hand started it* |
| `mise run shipyard:stop` | *Drains the machine's serve from whichever checkout it serves, so it takes no new job and stops once its runners finish the jobs they run, then holds the machine's lock while a command given after `--` runs, such as removing the worktree a serve ran from, starts the drained serve again from its checkout where that checkout remains, and exits with that command's status* |
| `mise run shipyard:retire` | *Asks first, then turns the pre-push hook off, removes the login service, drains the serve, and, holding the machine's lock meanwhile, deletes the `SHIPYARD` variable and every runner named `shipyard-` the repository still registers* |

`shipyard:serve` cleans up and recovers on its own, so a running machine needs no tending:

- Ctrl-C, `SIGTERM`, and `SIGHUP`, as a logout sends, each stop every container it started and remove every runner it minted before it closes the podman machine, and the hook starts the serve in a session of its own, so closing the terminal the push ran in stops nothing
- Each runner's name carries the machine's tag, drawn at random once for the user on the machine, as `shipyard-macos-0a1b2c3d-1`, and each poll removes every runner under that tag that runs no job and that the serve does not tend, so a serve that ended without its cleanup, as on a crash or a power loss, leaves nothing registered past the next serve's first poll, while every other machine's runners are left alone
- A poll that finds fewer jobs queued than runners waiting, as where another machine took one, removes each runner past the queue, so no runner waits while nothing is queued
- A container that ends before finishing its job has its runner removed, and the next poll mints again for the job while it still queues
- A podman machine stopped by sleep or by hand is started again before the next mint, and a podman machine or pod a crashed serve left still running a job is taken as it stands rather than replaced
- A poll that fails, a GitHub call cut off or rate limited among them, is tried again after a wait drawn at random from a window that opens at 15 seconds and doubles up to five minutes, and a runner whose container fails ends alone while the serve keeps serving
- A runner that loses its connection to GitHub is left to reconnect, as the runner does itself
- One serve runs on a machine at a time, holding a lock under `~/.local/state/tidemark/` that the hook, `shipyard:stop`, and a serve started by hand all find whatever environment runs them. A serve started by hand refuses while another serves, naming the checkout that serve runs from, whereas the serve a push starts waits up to 3 minutes for one that is stopping as the push lands, and each push holds a running serve off its idle stop for another 30 minutes. A serve stops once git no longer reads the checkout it runs from, as once that worktree is removed, and lets the lock go

How each platform serves:

- On macOS, `shipyard:serve` creates a podman machine named `shipyard` from the `podman`, `gvproxy`, and `vfkit` that `.mise/mise.lock` records, holding every CPU of the Mac's but two and half its memory, which bound every job together, and sharing no folder with the Mac, where Podman's default shares `/Users`, `/private`, and `/var/folders`. It sets a machine an earlier serve left at another size to that shape through `podman machine set`, starts it only once a job it takes queues, and stops it once it has no work of its own
- On Linux and WSL 2, the distro's own Podman engine runs the containers inside a pod named `shipyard`, which holds them together to every CPU of the host's but two and half its memory, and `mise doctor project` checks what it needs through `shipyard:engine`, `shipyard:cpuset`, `shipyard:inhibit`, and `shipyard:wsl`, each hinting the command that sets it up, which `shipyard:install` and `shipyard:serve` require to pass
- On WSL 2, `/etc/wsl.conf` applies to [one distro at a time](https://learn.microsoft.com/en-us/windows/wsl/wsl-config), so a distro kept for serving, [installed through `wsl.exe --install`](https://learn.microsoft.com/en-us/windows/wsl/basic-commands) under an unused Ubuntu name `wsl.exe --list --online` prints and holding its own clone, serves with interop and automount off, while the distro the editor connects to keeps both on and passes `shipyard:wsl` by holding no Podman. The serving distro takes `mise run shipyard:serve` by hand, since a push from the editor's distro starts no serve in it. WSL 2 gives a distro [half of Windows' memory](https://learn.microsoft.com/en-us/windows/wsl/wsl-config) by default, and the pod holds half of the distro's, so a laptop with 8 GB serves on 2 GB, where a push's `site:cover` and `py:cover` rows do not finish within their jobs' limits
- Each container's `PYTEST_XDIST_AUTO_NUM_WORKERS`, `VITEST_MAX_WORKERS`, and `PYTHON_CPU_COUNT` read the shipyard's CPUs divided among the containers running once it starts, and one at the least, so jobs running together share the CPUs rather than each claiming all of them
- `shipyard:serve` holds the machine awake while a runner runs, through `caffeinate` on macOS and `systemd-inhibit` on Linux, which on WSL 2 holds the distro alone while Windows' own power settings govern the host. It stops a container still running once its job outlives the jobs' `timeout-minutes`, and stops serving once the repository reads as public, since a pull request from a fork brings its own workflow. It also mints nothing while `SHIPYARD` reads other than `true`, naming the command that sets it
- Run `mise run shipyard:retire` before the repository turns public, so the repository registers no self-hosted runner a fork's pull request could reach, and every other machine still serving stops at its next poll once the repository reads as public
- `mise lift` names the runner image behind once GitHub publishes a newer runner, since GitHub stops sending jobs to a runner more than 30 days behind a release

---

## 🏝️ Previewing the Site

No branch gets a deployed preview. The `🌊 Pages` workflow builds and deploys only on a push to `main`, and the `github-pages` environment accepts a deployment from `main` alone, so a workflow run dispatched from a branch builds the site and then stops at the deploy job. A reviewer who wants to see a change before it merges reads it locally.

| **Command** | **What It Gives You** |
|---|---|
| `mise serve` | *The site at the address it prints, reloading each page as the file behind it is edited* |
| `mise build` | *The same build the deploy runs, written to `docs/.vitepress/dist`* |
| `mise linkcheck` | *Every link, asset, and heading fragment in that build checked against the files it wrote* |

The dev server reads the pages under `docs/pages/` directly, so a page shows its edit without a rebuild, whereas `mise build` is what proves the build the workflow will publish. Run `mise build` before asking for review on a change to the theme or the configuration, since the dev server resolves a few things a production build does not.

---

## 🌕 Releasing Every Week

A release ships once a week ahead of the Thursday class and carries whatever merged since the last one. The version lives in `pyproject.toml`, and `mise bump` moves it to the next minor release (*`0.1.0`, then `0.2.0`*) at the start of each week. That change merges before any other, so the draft for the week's release exists before the first of the week's changes lands, and its notes list each pull request as it merges.

1. Take the bump issue from the open milestone, titled for the version it moves to, and create its branch from the issue's Development section or through `gh issue develop <N> --base main --name <N>/version-bump`, which links the pull request to the issue so its merge closes it (*`63/version-bump`*).
2. Run `mise bump`, then `mise verify`. `mise bump` moves `[project].version` in `pyproject.toml` to the next minor release and writes the same version into `uv.lock`, whereas `mise bump -- --major` moves it to the next major release (*`0.5.0` to `1.0.0`*) and `mise bump -- --patch` to the next patch release (*`1.0.0` to `1.0.1`*).
3. Commit the bump as `chore(build): bump version to <version>`, open the pull request under the issue's title with the `⛵ tooling` label and the fixed body at `.claude/skills/deliver/bump.md`, and squash-merge it ahead of every other pull request that week. Every merge to `main` then fires the `🌊 Draft` workflow, which creates or refreshes the week's draft as `.claude/docs/ci.md` → The Draft on Every Merge sets out.
4. On release day, `mise run gha:roll` fetches every source, packs the tars a release carries, puts them on the draft, publishes the draft once `main` still heads the commit they were packed from, and rolls the milestones over into the next minor release's milestone, or into the one `-- --next <title>` names, a major and a minor version (*`1.0` after `0.5`*) or one with a patch as well (*`1.0.1` after `1.0`*), refusing a title of any other form or one naming no later version than the released one. It runs from a checkout of `main`'s head holding nothing uncommitted, and it is the one way a release is published, never the Publish button on the Releases page, since a release published there carries only the tars the draft already held and takes none afterward. The rollover writes to GitHub, so it runs through the steps `.claude/docs/release.md` → Release Day sets out.

A fix merged mid-week ships in that week's release, because the version on `main` already names that release from the moment the bump merges.

| **Item** | **Convention** |
|---|---|
| Bump | `mise bump`, merged ahead of every other pull request that week |
| Version | Bare semver in `[project].version`, with no `v` prefix and no pre-release suffix, so the `uv` and PEP 440 spellings coincide |
| Pull request | `[N]` and the bump issue's title, labeled `⛵ tooling` |
| Tag | Landed by publishing the draft, never pushed by hand, and kept by the tag ruleset from moving or being deleted |
| Milestone | Named for the minor line (*`0.2`*) or for a patch release (*`1.0.1`*), one open at a time, due on the Thursday its release ships |
| Release | Titled with the bare version and published as the draft stands, its notes the generated list beneath the line naming its replay, carrying one Zstandard tar for each gauge source, one for the GEOID18 grid, one for NGL's table, and one for each SWOT file, each opening on its source's credits, which a clone's first fetch seeds from, beside the site its build deployed as `site.tar` |

---

## 🤿 Testing

Tests live under `tests/` and run through `mise test`, with the suite under coverage through `mise cover`. The kinds of test the repository runs, and where each lives:

| **Kind** | **Tool** | **Where It Lives** |
|---|---|---|
| Unit | `pytest`, one test per behavior, with `pytest.mark.parametrize` carrying its cases, each with a readable id and drawn from the package's own declarations wherever one exists, in place of a loop inside the test so a failure names the case that broke | *`tests/<subpackage>/<module>.py`, mirroring `src/tidemark/` so each subpackage holds one module per module under test, with the task tests under `tests/tasks/`, the hook tests under `tests/hooks/`, and `tests/isolation.py` pinning that no test reads the developer's shell variables or home directory, or opens a connection outside the `network` mark* |
| Snapshot | syrupy, reviewed as a diff when the output changes | *`tests/<subpackage>/fixtures/<module>/`, holding the CLI help text and the commands or the output a task test pins, as plain files* |
| Network | `pytest` against NASA Earthdata, the NERACOOS ERDDAP, the NOAA CO-OPS API, and the USGS Water Data API | *Marked `network`, run alone with `mise test -- -m network` before a release, and deselected from every other run* |
| End-to-end | The pipeline tasks from a fresh clone | *The data tasks **[The Tasks](https://tidemark.fyi/reproduce/tasks#data)** names and `tidemark run`, before a release* |
| Regression | Vitest's file snapshots | *Each drawing under `docs/pages/figures/`, which the site suite compares against what its module draws, and `mise draw` rewrites* |

| **Piece** | **Purpose** |
|---|---|
| `invoke` runner | Runs `tidemark` with the given tokens through one captured console per stream, so a test reads the line the command returned apart from the message it wrote. A test imports it from `tests/common/cli.py` |
| `answering` fixture | Points a record's session at a stand-in that answers with each response it was given, and records every call, so a test exercises the real request path offline |
| `data` fixture | Returns a `Store` rooted at a temporary directory, so a test fills a data root of its own |
| `environment` fixture | Clears every shell variable that would let the machine change a result, each named once in the `Withheld` record in `tests/conftest.py` under the group whose docstring says what it holds, for the whole run through the autouse `isolated` fixture and again for each test, then points `HOME` at an empty directory the test owns |
| `shipped` fixture | Points every read and write of `stations.parquet` at a copy inside a temporary directory, so a test rebuilds the catalog without touching the table the package ships |
| `network` mark | A test that reaches a live service |
| `slow` mark | A test that runs longer than a few seconds, so a fast local run deselects it |
| Socket guard | `--disable-socket` stops every test from opening a network connection, and a test carrying the `network` mark can reach a live service again through pytest-socket's `enable_socket` mark |
| Workers | pytest-xdist runs `mise test` and `mise cover` on one worker per core, each test module whole on one worker, while every worker shuffles from the one seed the run prints. A run naming the paths it tests (*`mise test tests/cli/app.py`*) runs in one process unless `-n` names a count of workers, and `mise test -- -n 0` runs the whole suite in one process, which a snapshot update needs |
| Coverage | `pytest-cov` measures the suite in the `🤿 Suite` row, and the `🌊 Pages` workflow pools its total with the site suite's, and publishes it for the README's badge after each merge, its summary linking both HTML reports and the recent totals |

A task under `.mise/tasks/` runs in CI on every pull request and sits outside coverage, so its tests pin what a workflow run cannot show, such as what the task decides from its inputs and the verdict each workflow gate exits with. Any further logic a task needs moves into `src/tidemark/`, where coverage measures it, the way the audit's checks sit in `tidemark.repo` with their cases under `tests/repo/`.

A change carries its tests in the same pull request as the code, and a figure a change produces is committed under `docs/pages/figures/`, which the repository view and the published site both render.

---

## 🪻 Code Style

- `mise format` rewrites the Python source to the house style, and `mise lint` reports every rewrite the formatter would make and every lint finding, so a finding is cleared by restructuring the source into its idiomatic shape rather than by a `# prose: ignore`, a `# prose: skip`, or a change of syntax made only to get past the rule.
- Every module and function opens with a multi-line docstring whose first sentence opens on the verb of the operation, and a `#` comment lands only where a line makes a non-default choice.
- The only `__init__.py` is `src/tidemark/cli/__init__.py`, which has to be a package at import time so it can hold the app the entry point names, and every other directory becomes a package the moment its first module lands, because `src/tidemark` is a namespace package.
- A function takes type hints on its signature, with built-in generics (*`list[int]`, `dict[str, float]`*) over the `typing` equivalents.
- polars and numpy are expressed over whole columns rather than walked a row at a time, a column is rewritten through `with_columns`, and randomness takes an explicit seed through `numpy.random.default_rng`.
- A hand-rolled loop, transform, or metric is checked against what polars, numpy, xarray, and pyproj already expose before it lands.
- A setting the analysis depends on (*the collection each pass comes from, the file each pass is read from, the distance around a gauge within which a fetch keeps a measurement*) is written once as a field of `PipelineConfig` in `src/tidemark/pipeline/config.py`, with a default and a docstring naming where that default comes from. It can then be changed for a single run with the flag cyclopts renders for that field, such as `--collection-variant`, or for every run with a `[tool.tidemark]` table.
- No notebook enters the repository, so prototyping happens in a scratch file that is never committed, and the answer lands as a function under `src/tidemark/`.
- Nothing under `data/` and no credential enters the repository.

---

## 📚 Citing a Study

When a sentence in an issue, a pull request, a comment, the README, or a page under `docs/` rests on a published study, it gets a footnote named after that study's key in `docs/references.bib`. Neither renderer shows the key itself, so two branches adding citations to one page never give a single label to two different studies. The published site also names the address of each note for its key (*`#footnote-lichtman2025`*), rather than its number, so a link to a note still reaches it after another citation is added above it. The footnote marker goes right after the claim, and its definition, written once per page, is the full citation:

```markdown
Against the water level gauges around the Severn Estuary, SWOT's water levels showed a root mean square difference of 0.14 m[^lichtman2025].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
```

A tracked Markdown file carries the marker alone, because `mise run docs:render` writes the definition of every study the file cites from that study's entry. The task writes the definitions at the end of the file in the order the claims first cite each study, which keeps the source reading the way the page does, and the `🦈 Audit` row fails a pull request where a definition has drifted from its entry. A label in the form of a key (*lowercase letters and four digits, with an optional letter after them, such as `lichtman2025`*) must name an entry in `docs/references.bib`, or the task fails, whereas any other label (*`[^note]`*) stays as it is written. An issue, a pull request, or a comment takes the definitions `mise run docs:cite -- <key>...` prints, one per key, because GitHub shows a marker with no definition as its bare label, and `mise run docs:cite -- --check` holds every entry carrying a DOI to the citation the [DOI resolver](https://support.datacite.org/docs/datacite-content-resolver) answers as CSL-JSON, printing each field that differs. It compares a study's title, journal, year, volume, issue, first author, and count of authors, leaving out the pages for the reason step 5 below gives.

The citation takes each part from the study's BibTeX entry:

| **Part** | **Form** |
|---|---|
| Authors | `Surname` for one author, `Surname & Surname` for two, or `Surname et al.` for three or more |
| Year | The year, followed by a period |
| Title | Title case inside double quotes, followed by a period, unless the title ends in its own question mark or exclamation mark |
| Journal | Italics, with `Volume(Issue): Pages` or the article number, leaving out `(Issue)` where the entry has no `number` and `: Pages` where the journal numbers neither, and writing a range of pages or of issues with an en dash (*`393–402` for the entry's `393--402`*), because GitHub and the published site both show two hyphens as they are |
| Link | The DOI inside angle brackets, `<https://doi.org/…>`, which GitHub and the published site both turn into a link, as each does for a bare URL |

A study is added to `docs/references.bib` only after someone on the team has read it in full and found that it can guide the method:

1. Request the study's BibTeX from Crossref with `curl -sL -H "Accept: application/x-bibtex" https://doi.org/<doi>`.
2. Save the entry in its alphabetical place under the key `<surname><year>`, built from the first author's surname in lowercase letters with accents, spaces, and punctuation removed (*`gomezenri2026` for Gómez-Enri*). A second study by the same first author in the same year adds a `b` to its key, and the key already in the file stays as it is, since issues, pull requests, and pages already cite it.
3. Keep only the `author`, `title`, `journal`, `year`, `volume`, `number`, `pages`, and `doi` fields, written the way the entries already there write them.
4. Write the title in title case, since Crossref returns some titles in sentence case.
5. Take the page range or article number from the paper itself, where the journal numbers one, since Crossref leaves `pages` out for some journals and gives the article's page count instead of its number for others.
6. Add an `annote` explaining what the study did, how similar it is to *Tidemark*, and how much it can guide our method.
7. Add a `priority` marking how strongly the study should shape the method, using the three values the JabRef reference manager defines for that field, `prio1` for high, `prio2` for medium, and `prio3` for low.

### Citing a Data Product

A table, a drawing, or a chart showing data a product supplies cites that product the same way, through a footnote named for its `@dataset` entry in `docs/references.bib`, which `mise run docs:render` defines and `mise run docs:cite` prints as it does a study's. The command panel's list of studies leaves the data products out.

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
4. Add an `addendum` holding the acknowledgment the publisher's terms ask work using the product to carry, word for word where the terms word one and worded from what they ask acknowledged where they word none, naming any change the project makes to the data, and none where the terms ask for none, since the citation then carries what the publisher's template sets out. The definition leaves it out, and `mise run docs:render` writes it once on the site, into **[Credits](https://tidemark.fyi/data/#credits)** on the Data overview, whereas the `CREDITS.md` of each release tar holding the product's data sets it beneath the citation.
5. Add a `shorthand`, the producer and the publisher as a caption shows them (*`AVISO/DUACS, CNES`*).
6. Add an `annote` saying what the project reads from the product.

A drawing in `FIGURES` names the key of each product it draws as its `cites`, which `mise draw` writes onto the committed file and `mise run docs:render` reads to write the caption beneath each page embedding it, each marker ahead of its `shorthand`. `mise run docs:cite -- --check` compares a product's title, year, and producers, beside its version and publisher wherever the entry and the resolver both hold one, and the `🦈 Audit` row fails a pull request where the station catalog's `operator` column names an operator no product's entry holds among its producers or as its `shorthand`.

---

## ⛴️ The Command Line

`tidemark` is a [cyclopts](https://cyclopts.readthedocs.io/) app declared in `src/tidemark/cli/__init__.py`, and every operation a reader runs lands as a subcommand in its own module under `cli/`:

| **Rule** | **Shape** |
|---|---|
| Registration | A typed function the app registers by calling the decorator as a function (*`app.command(catalog)`*), whose docstring is its help text, so a subcommand module carries no decorator and stays importable on its own |
| Name | A single lowercase verb naming the operation (*`tidemark catalog`, `tidemark run`*), taking a noun argument where the verb has one (*`tidemark run targets`*) |
| Parameters | Typed, with defaults, so the help lists each one with its type and the tokens it accepts |
| Help | `--help` on the app and on every subcommand, and `--version` from the package metadata |
| Examples | The docstring closes on an `Examples:` section, each example a sentence ending on a colon above a fenced `bash` block, which `--help` leaves out, and **[The Command Line](https://tidemark.fyi/reproduce/commands)** sets beneath the subcommand's options |
| Reference | **[The Command Line](https://tidemark.fyi/reproduce/commands)** carries a section per subcommand rendered from that docstring and from the file of the task that runs it, which `mise run docs:render` brings forward, and the `🦈 Audit` row gates against drift |
