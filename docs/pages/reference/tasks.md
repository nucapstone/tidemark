# The Task Reference

[`mise`](https://mise.jdx.dev) runs the development loop, where most tasks are an executable file at `.mise/tasks/<group>/<name>` that `mise` discovers on its own and the rest are declared inline in `.mise/config.toml`, and `mise tasks` lists both. This page says what each group is for and names every task in it, with the form a reader types first, whereas a task declaring `hide = true`, which exists for a workflow or a hook rather than for a reader, appears neither here nor in `mise tasks`.

## Running a Task

The tasks run most often answer to a one-word alias, so `mise audit` is the whole command, whereas a task carrying no alias runs by its full `<group>:<name>` name behind `mise run`, as in `mise run data:catalog`.

Whatever follows the task name reaches the tool the task wraps wherever the task's file passes it on, so `mise test -k prepare` hands `-k prepare` to `pytest`.

## The Groups

### Data

The `data:` group reaches the services the project reads, packs what each fetch keeps into the tars a weekly release carries, and clears what a fetch left behind. A fetch writes under [`data/`](../reproduce/clone.md#the-data-directory), which git ignores, whereas the catalog rebuild writes the station table the package ships, which [Inside the Station Catalog](../sources/stations.md) describes in full.

<!-- tidemark-tasks-data -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run data:browse` | `data:browse` | *Open Hamilton's experiment viewer over every run `tidemark run` recorded under `data/runs/`* |
| `mise run data:catalog` | `data:catalog` | *Rebuild the station catalog from the services that publish the gauge metadata* |
| `mise run data:clean` | `data:clean` | *Remove everything under `data/` except `data/provided/`, `data/runs/`, and `.gitkeep`* |
| `mise run data:fetch:gauges` | `data:fetch:gauges` | *Seed the NOAA stations from the newest release, then fetch what each gauge's water level series lacks from the NERACOOS ERDDAP or NOAA's CO-OPS Data API into `data/gauges/`, or only the gauges named after `--`* |
| `mise run data:fetch:swot` | `data:fetch:swot` | *Seed each SWOT file from the newest release, then fetch every SWOT pass within reach of a gauge into `data/swot/`, PO.DAAC's Level 2 Expert and Unsmoothed files and, for `l3`, AVISO's Level 3 Unsmoothed product, beside each file's table of samples* |
| `mise run data:login:aviso` | `data:login:aviso` | *Log in to AVISO+ once, saving a login typed at the prompt to `~/.netrc` beside the Earthdata one* |
| `mise run data:login:earthdata` | `data:login:earthdata` | *Log in to NASA Earthdata once, saving a login typed at the prompt to `~/.netrc`* |
| `mise run data:pack` | `data:pack` | *Pack what each source's fetch keeps under `data/` into the Zstandard tars a release carries for it, or only the tars named after `--`* |
| `mise run data:schedule` | `data:schedule` | *Rebuild the pass schedule the package ships from the passes under `data/swot/`* |

<!-- /tidemark-tasks-data -->

### Docs

The `docs:` group rewrites every region a page takes from a declaration the repository already carries, such as the subcommands on [The Command Line](commands.md) and the tables on this page, which read each task out of the listing `mise` keeps from the frontmatter every task declares.

<!-- tidemark-tasks-docs -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise render` | `docs:render` | *Render each page's tables and footnotes from the declarations* |

<!-- /tidemark-tasks-docs -->

### GitHub Actions

The `gha:` group holds the GitHub-side plumbing and the lint over the workflows, which is why no task in it carries an alias. The workflows run `gha:attach`, `gha:cut`, `gha:prune`, `gha:reuse`, `gha:summarize`, and `gha:sweep` on the runner, and `gha:lint` runs on a pull request and in `mise verify` alike, whereas `gha:sync:labels` and `gha:sync:rulesets` apply a registry to the repository, `gha:roll` runs the `🌊 Data` workflow that attaches the week's data, publishes the release, and rolls the milestones over on release day, and `gha:place` places each open issue and pull request without a milestone in the open one, each run by hand once a maintainer has approved the change.

<!-- tidemark-tasks-gha -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run gha:attach` | `gha:attach` | *Attach each tar a directory holds to the draft that lacks it* |
| `mise run gha:cut` | `gha:cut` | *Create, refresh, or deny the draft for the manifest's version* |
| `mise run gha:lint` | `gha:lint` | *Lint the workflows and the composite action with `zizmor`, as annotations under GitHub Actions* |
| `mise run gha:place` | `gha:place` | *Place each open issue and pull request without a milestone in the open one* |
| `mise run gha:prune` | `gha:prune` | *Delete the Actions cache entries newer workflow runs replaced* |
| `mise run gha:reuse` | `gha:reuse` | *Unpack each coverage report a run of the deployed tree attached* |
| `mise run gha:roll` | `gha:roll` | *Attach the data, publish the release, and roll the open work over* |
| `mise run gha:summarize` | `gha:summarize` | *Write a workflow step summary and exit with its gate verdict* |
| `mise run gha:sweep` | `gha:sweep` | *Delete every artifact one workflow run uploaded* |
| `mise run gha:sync:labels` | `gha:sync:labels` | *Sync the GitHub labels to the registry at `.github/labels.toml`* |
| `mise run gha:sync:rulesets` | `gha:sync:rulesets` | *Apply the rulesets and the settings at `.github/settings.toml`* |

<!-- /tidemark-tasks-gha -->

### Locks

The `lock:` group keeps `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script declaring its own dependencies in step with the manifests they resolve, and `lock:check` also fails where a published advisory names a package version `uv.lock`, a script's lockfile, or `docs/bun.lock` pins. `lock:lift` reads the newest release of each pin from the manager that resolves it and lists every pin behind one, where `-- --try` lifts them all in a scratch clone and runs `mise verify` there and `-- --write` writes the lift into the checkout. Each runs every time.

<!-- tidemark-tasks-lock -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise lockfile` | `lock:check` | *Verify every lockfile matches its manifest and no uv or bun lockfile pins a version a published advisory names* |
| `mise lift` | `lock:lift` | *List the pins behind their newest release, and try or write them* |
| `mise relock` | `lock:sync` | *Re-resolve every lockfile against its manifest* |

<!-- /tidemark-tasks-lock -->

### Python

The `py:` group is the inner loop, covering the test suite, the list of test names the suite collects, the suite under coverage, and the formatter in both its rewriting and its reporting modes.

<!-- tidemark-tasks-py -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise collect` | `py:collect` | *Print the name of every test the suite collects in sorted order, passing any further arguments to `pytest`* |
| `mise cover` | `py:cover` | *Run the test suite under coverage, failing below `fail_under`, writing the HTML and JSON reports, and passing any further arguments to `pytest`* |
| `mise format` | `py:format` | *Rewrite the Python source to the house style, passing any further arguments to the formatter* |
| `mise lint` | `py:lint` | *Report every formatting rewrite and lint finding, as annotations under GitHub Actions* |
| `mise test` | `py:test` | *Run the test suite, passing any further arguments to `pytest`* |

<!-- /tidemark-tasks-py -->

### Repository

The `repo:` group holds the gates, the coverage total, and the version bump that starts each week's release, where `repo:audit` checks the invariants no other gate covers and `repo:verify` runs locally what GitHub Actions runs on a pull request. `repo:bump` writes the next minor version (*`0.2.0` to `0.3.0`*) into `pyproject.toml` and `uv.lock` through `uv version --bump minor`.

<!-- tidemark-tasks-repo -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise audit` | `repo:audit` | *Audit the pins, the registries, the gates, and the task tree* |
| `mise bump` | `repo:bump` | *Move the version to the next minor release* |
| `mise tally` | `repo:tally` | *Print the pooled coverage total the README badge reads* |
| `mise verify` | `repo:verify` | *Run the full local CI sweep* |

<!-- /tidemark-tasks-repo -->

### Site

The `site:` group builds, serves, and checks the VitePress site under `docs/`, covering the production build the `🌊 Pages` workflow deploys, the dev server, and the site's own suite, and `mise verify` runs its checks beside the package's, as [One Gate per Change](../reproduce/gates.md#one-gate-per-change) lists.

<!-- tidemark-tasks-site -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise build` | `site:build` | *Build docs/ into docs/.vitepress/dist, which the Pages workflow deploys* |
| `mise run site:cover` | `site:cover` | *Run the site suite under coverage, failing below the 95% thresholds* |
| `mise draw` | `site:draw` | *Write each drawing a page embeds to docs/pages/figures/ from the module that draws it* |
| `mise run site:install` | `site:install` | *Install the site's dependencies against the frozen lockfile* |
| `mise linkcheck` | `site:linkcheck` | *Check every link and fragment written into the built site, the README, the contributing guide, and the classroom documents against what exists* |
| `mise run site:lint` | `site:lint` | *Lint the site's TypeScript and Vue with `oxlint`, as annotations under GitHub Actions* |
| `mise proof` | `site:proof` | *Check every drawing in the built site against the sheet the build serves beside it* |
| `mise scour` | `site:scour` | *Scour the site for unused files, exports, and dependencies and for import cycles* |
| `mise serve` | `site:serve` | *Serve docs/ with hot reloading for local editing* |
| `mise run site:test` | `site:test` | *Run the site suite with `vitest`, forwarding any further arguments* |
| `mise typecheck` | `site:typecheck` | *Type-check the site's TypeScript with `tsc`, refusing a single-file component* |

<!-- /tidemark-tasks-site -->

### Workspace

The `workspace:` group reaches the directory that holds every worktree, which is not itself a checkout. Its task links what a session reads from this checkout's `.claude/` into that directory, so a session started there reads the same configuration as one inside a worktree.

<!-- tidemark-tasks-workspace -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run workspace:link` | `workspace:link` | *Link this checkout's agents, settings, hooks, and skills into the `.claude` directory above the worktrees* |

<!-- /tidemark-tasks-workspace -->
