# The Tasks

Beside the subcommands [The Command Line](commands.md) sets out, [`mise`](https://mise.jdx.dev) runs the development loop as [tasks](https://mise.jdx.dev/tasks/), most of them an executable file at `.mise/tasks/<group>/<name>` and the rest declared inline in `.mise/config.toml`, and `mise tasks` lists both. This page says what each group is for and names every task in it, with the form a reader types first, whereas a task declaring `hide = true`, which exists for a workflow or a hook rather than for a reader, appears neither here nor in `mise tasks`.

## Running a Task

The tasks run most often answer to a one-word alias, so `mise vet` is the whole command, whereas a task carrying no alias runs by its full `<group>:<name>` name behind `mise run`, as in `mise run data:catalog`.

Whatever follows the task name reaches the tool the task wraps wherever the task's file passes it on, so `mise test -k prepare` hands `-k prepare` to `pytest`.

## The Groups

### Data

The `data:` group reaches the services the project reads, packs what each fetch keeps into the tars a release carries, rebuilds the tables the package ships, opens [the record of each run](../methods/graph.md#each-run-s-record), and clears what a fetch left behind. A fetch writes under [`data/`](../data/index.md#the-data-directory), which git ignores, whereas a rebuild writes the [station catalog](../data/stations.md) or the [pass schedule](../methods/schedule.md) into the package.

<!-- tidemark-tasks-data -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run data:browse` | `data:browse` | *Open Hamilton's experiment viewer over every run `tidemark run` recorded under `data/runs/`* |
| `mise run data:catalog` | `data:catalog` | *Rebuild the station catalog from the services that publish the gauge metadata* |
| `mise run data:clean` | `data:clean` | *Remove everything under `data/` except `data/provided/` and `data/runs/`* |
| `mise run data:compare` | `data:compare` | *Rebuild the comparison of SWOT with the gauges the package ships from the passes and series under `data/`* |
| `mise run data:downloads` | `data:downloads` | *Print how many times GitHub has served the AVISO tar each release carries* |
| `mise run data:fetch:coast` | `data:fetch:coast` | *Seed the OpenStreetMap coastline osmdata derives from the newest release carrying it, or fetch it and cut it to the box around every gauge, into `data/coast/`, or fetch it again under `-- --refresh`* |
| `mise run data:fetch:gauges` | `data:fetch:gauges` | *Seed the NOAA stations and the USGS gauges from the newest release carrying each, then fetch what each gauge's water level series lacks from the NERACOOS ERDDAP, NOAA's CO-OPS Data API, or the USGS Water Data API into `data/gauges/`, or only the gauges named after `--`* |
| `mise run data:fetch:geoid` | `data:fetch:geoid` | *Seed the GEOID18 grid NGS publishes from the newest release carrying it, or fetch it as PROJ's CDN serves it, into `data/geoid/`, or fetch it again under `-- --refresh`* |
| `mise run data:fetch:gnss` | `data:fetch:gnss` | *Seed the Nevada Geodetic Laboratory's table of GNSS station velocities from the newest release carrying it, or fetch it, into `data/gnss/`, or the newest under `-- --refresh`* |
| `mise run data:fetch:swot` | `data:fetch:swot` | *Seed each SWOT file from the newest release carrying it, then fetch every SWOT pass within reach of a gauge into `data/swot/`, PO.DAAC's Level 2 Expert and Unsmoothed files and, for `l3`, AVISO's Level 3 Unsmoothed product, or every pass again under `-- --refresh`, and bring the samples table up to date* |
| `mise run data:fetch:tides` | `data:fetch:tides` | *Fetch the EC2015 tidal database, cut to every gauge's reach, beside NOAA's predicted tide at each harmonic station a gauge's head reads and GoMOFS's hourly water level around each gauge whose head reads GoMOFS and each gauge the sweep scores, into `data/gauges/`, or the database again under `-- --refresh`* |
| `mise run data:login:aviso` | `data:login:aviso` | *Log in to AVISO+ once, saving a login typed at the prompt to `~/.netrc` beside the Earthdata one* |
| `mise run data:login:earthdata` | `data:login:earthdata` | *Log in to NASA Earthdata once, saving a login typed at the prompt to `~/.netrc`* |
| `mise run data:login:usgs` | `data:login:usgs` | *Log in to USGS once, saving a Water Data API key typed at the prompt to `~/.netrc`, which raises the hourly limit on requests* |
| `mise run data:measure` | `data:measure` | *Rebuild how far SWOT departs from each gauge, the tables the package ships, from the samples and series under `data/`* |
| `mise run data:pack` | `data:pack` | *Pack what each source's fetch keeps under `data/` into the Zstandard tars a release carries for it* |
| `mise run data:schedule` | `data:schedule` | *Rebuild the pass schedule the package ships from the passes under `data/swot/`* |
| `mise run data:tune` | `data:tune` | *Write the setting the sweep picks and the best setting under each transfer at each radius, the tables the package ships, from the sweep `tidemark run sweep` computes* |
| `mise run data:update` | `data:update` | *Fetch every source, rebuild each shipped table that differs, and offer the roll once nothing changed* |

<!-- /tidemark-tasks-data -->

### Docs

The `docs:` group rewrites every region a page takes from a declaration the repository already carries, such as the subcommands on [The Command Line](commands.md) and the tables on this page, which read each task out of the listing `mise` keeps from the frontmatter every task declares.

<!-- tidemark-tasks-docs -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise cite` | `docs:cite` | *Print each entry's footnote, or check each DOI under `-- --check`* |
| `mise render` | `docs:render` | *Render the tables, footnotes, and marks the declarations describe* |

<!-- /tidemark-tasks-docs -->

### GitHub Actions

The `gha:` group holds the GitHub-side plumbing and the lint over the workflows, which is why no task in it carries an alias. The workflows run `gha:cut`, `gha:prune`, `gha:reuse`, and `gha:summarize` on the runner, and `gha:lint` runs on [a pull request](gates.md#one-gate-per-change) and in [`mise verify`](#repository) alike, whereas `gha:attach`, `gha:place`, `gha:roll`, `gha:sync:labels`, and `gha:sync:rulesets` change the repository on GitHub, so each runs by hand once a maintainer has approved the change. `gha:roll` runs `gha:attach` itself, which puts [the files `packs.json` pins](../data/index.md#the-release) and the site on the draft before it is published, and neither task fetches or packs anything.

<!-- tidemark-tasks-gha -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run gha:attach` | `gha:attach` | *Put the pinned files and the site on the draft release* |
| `mise run gha:cut` | `gha:cut` | *Create, refresh, or deny the draft for the manifest's version* |
| `mise run gha:lint` | `gha:lint` | *Lint the workflows and the composite action with `zizmor`, as annotations under GitHub Actions* |
| `mise run gha:place` | `gha:place` | *Place each open issue and pull request without a milestone in the open one* |
| `mise run gha:prune` | `gha:prune` | *Delete the Actions cache entries newer workflow runs replaced* |
| `mise run gha:reuse` | `gha:reuse` | *Unpack each coverage report a run of the deployed tree attached* |
| `mise run gha:roll` | `gha:roll` | *Publish the release main pins and roll the open work over* |
| `mise run gha:summarize` | `gha:summarize` | *Write a workflow step summary and exit with its gate verdict* |
| `mise run gha:sync:labels` | `gha:sync:labels` | *Sync the GitHub labels to the registry at `.github/settings.toml`* |
| `mise run gha:sync:rulesets` | `gha:sync:rulesets` | *Apply the rulesets and the settings at `.github/settings.toml`* |

<!-- /tidemark-tasks-gha -->

### Locks

The `lock:` group keeps `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script declaring its own dependencies in step with the manifests they resolve, and `lock:check` also fails on a version of a package or a pinned tool that a published advisory names, or on a dependency of the site's that pins no exact version. `lock:lift` reads the newest release of each pin from the manager that resolves it and lists every pin behind one, where `-- --try` lifts them all in a scratch clone and runs `mise verify` there and `-- --write` writes the lift into the checkout. Each runs every time.

<!-- tidemark-tasks-lock -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise lockfile` | `lock:check` | *Verify every lockfile matches its manifest, `pyproject.toml` and `.mise/config.toml` hold releases back for the same number of days, the site's manifests pin each dependency exactly, no uv or bun lockfile and no tool `.mise/config.toml` pins carries a version a published advisory names, `mise audit` leaves no pinned tool unchecked, and `docs/public/mise` is the installer for the pinned mise* |
| `mise lift` | `lock:lift` | *List the pins behind their newest release, and try or write them* |
| `mise relock` | `lock:sync` | *Re-resolve every lockfile against its manifest* |

<!-- /tidemark-tasks-lock -->

### Python

The `py:` group is the inner loop, covering the Python test suite and the formatter.

<!-- tidemark-tasks-py -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise affected` | `py:affected` | *Run the tests reaching the Python changed since the last passing run, by the record `pytest-testmon` keeps, after `py:whole` runs every test once a file every test reads changed, beside each test module reading a file changed since then, by the record `tidemark.tooling.repo.reads` keeps, passing any further arguments to `pytest`* |
| `mise collect` | `py:collect` | *Print the name of every test the suite collects in sorted order, passing any further arguments to `pytest`* |
| `mise cover` | `py:cover` | *Run the test suite under coverage, failing below `fail_under`, writing the HTML and JSON reports beside the JUnit XML results, and passing any further arguments to `pytest`* |
| `mise format` | `py:format` | *Rewrite the Python source to the house style, passing any further arguments to the formatter* |
| `mise lint` | `py:lint` | *Report every formatting rewrite and lint finding, as annotations under GitHub Actions* |
| `mise test` | `py:test` | *Run the test suite, passing any further arguments to `pytest`* |
| `mise run py:whole` | `py:whole` | *Run every test and keep the record `py:affected` reads, once a file every test reads or compiled code reads unheard changed since the last run, which mise reads from the contents of the `sources`* |

<!-- /tidemark-tasks-py -->

### Repository

The `repo:` group holds the gates, the coverage total, and the version bump that opens each release, where `repo:audit` checks [the invariants no other gate covers](gates.md#the-declarations-agree) and `repo:verify` runs locally what GitHub Actions runs on a pull request. `repo:check` runs the lints, the type check, and only the tests a change reaches before a commit, which `py:affected` selects through the record `pytest-testmon` keeps of the Python each test runs and a record of the files each test module reads from disk, and `site:affected` through `vitest --changed`, leaving the full suite to GitHub Actions. `repo:bump` writes the next minor version (*`0.2.0` to `0.3.0`*) into `pyproject.toml` and `uv.lock` through [`uv version --bump minor`](https://docs.astral.sh/uv/reference/cli/#uv-version), the next major version (*`0.5.0` to `1.0.0`*) through `uv version --bump major` under `--major`, or the next patch version (*`1.0.0` to `1.0.1`*) through `uv version --bump patch` under `--patch`.

<!-- tidemark-tasks-repo -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise vet` | `repo:audit` | *Audit the pins, the registries, the gates, and the task tree* |
| `mise bump` | `repo:bump` | *Move the version to the next minor release* |
| `mise check` | `repo:check` | *Run the lints, the type check, and the tests a change reaches, the check before each commit, leaving the full suite to CI and `mise verify`* |
| `mise merges` | `repo:merges` | *Report how a commit merges with each open pull request* |
| `mise tally` | `repo:tally` | *Print the pooled coverage total the README badge reads* |
| `mise verify` | `repo:verify` | *Run the full local CI sweep* |

<!-- /tidemark-tasks-repo -->

### Setup

The `setup:` group holds `setup`, the task [the setup script](clone.md#the-setup-script) runs on a clone, which installs each tool `.mise/config.toml` pins and then the site's dependencies, and with `--replay <tag>` goes on to replay that release.

<!-- tidemark-tasks-setup -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run setup` | `setup` | *Install the tools and the site's dependencies, then replay the release `--replay` names* |

<!-- /tidemark-tasks-setup -->

### Site

The `site:` group builds, serves, and checks the [VitePress](https://vitepress.dev/) site under `docs/`, and `mise verify` runs its checks beside the package's, as [One Gate per Change](gates.md#one-gate-per-change) lists.

<!-- tidemark-tasks-site -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run site:affected` | `site:affected` | *Run the site tests whose module graph reaches a file changed since the branch left `main`, forwarding any further arguments* |
| `mise axe` | `site:axe` | *Check every built page in both schemes for accessibility violations through `axe-core`, at 390 and 768 px for a page wider than the viewport, at 390 and 1024 px for install terminal type other than 14 px, at 1280 px for an install terminal row wider than its screen, and at 1280 px for the Reproduce overview's open step's words off their 340 px column, at 1281 and 1920 px for its preview off 33% of the step's width, at 390, 768, 1280, and 1920 px in either scheme for a step's preview frame off the height or width of the widget it holds, before and after the window resizes, at 1280 and 1920 px for another page of the section without its On This Page column, at every width for the overview's walkthrough short of the window's width, its title words over the rose, its cards off one pair of edges, its line of soundings off the buoys, the walkthrough or its cards on a ground of their own in either scheme, a section after it, or a pick of a release that moves its title card, sets the chip past the card's content edge, sets its caret other than 14 px inside the chip's right edge, other than 10 px after the chip's words beneath a desk, or within 10 px of them on one, or sets the caption off its place beside the chip from a tablet up, or a listed release whose mark sits off its row's middle, whose detail sits off its place under its title's left edge, or whose row stands under 56 px tall, at 1920 px for the release chip other than 264 px wide or off either edge of its open list in either scheme, at 1280 px, and at 390 px on a touch phone once tapped open and shut, for the release chip's detail off ink while hovered or open, or a row's detail in ink, in either scheme, at 1280 and 1920 px for its footer off its 688 px column, for a rule along its edge that fails to bring its sidebar over and take it away, for a rule or a bar's left section off the sidebar's color in either scheme, and for an arrival that peeks the sidebar out other than once or under reduced motion, at 390 and 768 px for an On This Page on the overview or a Menu that fails to open its sidebar, under Playwright Test* |
| `mise build` | `site:build` | *Build docs/ into docs/.vitepress/dist, which the Pages workflow deploys, or under `SITE_BUILT` hold the site already there to the commit checked out* |
| `mise run site:chromium` | `site:chromium` | *Install the headless Chromium, Firefox, and WebKit Playwright Test runs into the shared ms-playwright cache, at the release `docs/package.json` pins* |
| `mise run site:cover` | `site:cover` | *Run the site suite under coverage, failing below the 95% thresholds* |
| `mise draw` | `site:draw` | *Write each drawing a page embeds to docs/pages/figures/, the terrain's levels to docs/public/terrain/, the stills the Reproduce walkthrough's previews draw to docs/.vitepress/lib/rendered/, and the README's seals to docs/assets/seals/ from the modules that draw them* |
| `mise run site:install` | `site:install` | *Install the site's dependencies against the frozen lockfile, skipped while every manifest and the lockfile hold the contents of the last install* |
| `mise linkcheck` | `site:linkcheck` | *Check every link and fragment written into the built site, the README, the contributing guide, and the classroom documents against what exists* |
| `mise run site:lint` | `site:lint` | *Lint the site's TypeScript and Vue with `oxlint` and its stylesheets with `stylelint`, as annotations under GitHub Actions* |
| `mise present` | `site:present` | *Build a talk under `docs/classroom/presentations/` where it is out of date, then play it in the browser* |
| `mise proof` | `site:proof` | *Check every drawing in the built site against the sheet the build serves beside it, the built sheet and every style a page sets for a length, a time, an opacity, a curve, a color, a scale, or a stacking order no declared value supplies, every opacity a page writes flat, and every coordinate written past the places a drawing rounds to* |
| `mise reel` | `site:reel` | *Write the drawing in motion the README opens on to docs/assets/reel.gif from the modules that draw it* |
| `mise replay` | `site:replay` | *Replay a release's data and site, or the working tree's* |
| `mise run site:replay:build` | `site:replay:build` | *Build a replay's site inside its clone* |
| `mise run site:replay:check` | `site:replay:check` | *Run a replay's checks inside its clone* |
| `mise run site:replay:compare` | `site:replay:compare` | *Compare a replay's rebuild with its release's site file by file* |
| `mise run site:replay:seed` | `site:replay:seed` | *Seed a replay's clone from its release's tars alone* |
| `mise scour` | `site:scour` | *Scour the site for unused files, exports, and dependencies and for import cycles* |
| `mise serve` | `site:serve` | *Serve docs/ with hot reloading for local editing* |
| `mise run site:test` | `site:test` | *Run the site suite with `vitest`, forwarding any further arguments* |
| `mise typecheck` | `site:typecheck` | *Type-check the site's TypeScript with `tsc`, refusing a single-file component* |
| `mise weigh` | `site:weigh` | *Weigh the theme, the CSS, the sheet KaTeX ships, the entry every page loads, each page's first load, and each visual's data against their budgets* |

<!-- /tidemark-tasks-site -->

### Workspace

The `workspace:` group reaches the directory that holds every worktree, which is not itself a checkout. Its task links what a session reads from this checkout's `.claude/` into that directory, so a session started there reads the same configuration as one inside a worktree.

<!-- tidemark-tasks-workspace -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run workspace:link` | `workspace:link` | *Link this checkout's agents, settings, hooks, and skills into the `.claude` directory above the worktrees* |

<!-- /tidemark-tasks-workspace -->
