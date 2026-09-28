# The Task Reference

[`mise`](https://mise.jdx.dev) runs the development loop. Most tasks are an executable file at `.mise/tasks/<group>/<name>` that `mise` discovers on its own, and the rest are declared inline in `.mise/config.toml`, so `mise tasks` lists them and no separate runner configuration exists. This page says what each group is for and names every task in it, with the form a reader types first. A task declaring `hide = true` reaches neither, since it exists for a workflow or a hook rather than for a reader.

## Running a Task

The tasks run most often answer to a one-word alias, so `mise audit` is the whole command. A task carrying no alias runs by its full `<group>:<name>` name behind `mise run`.

| **Invocation** | **What It Runs** |
|---|---|
| `mise audit` | *A task by the one-word alias the most-used tasks carry* |
| `mise run data:catalog` | *A task carrying no alias, by its full `<group>:<name>` name* |

Whatever follows the task name reaches the tool the task wraps, so `mise test -k prepare` hands `-k prepare` to `pytest`.

## The Groups

Each group below says what it covers, then names every task it carries.

### Data

The `data:` group reaches the services the project reads and clears what a fetch left behind. A fetch writes under `data/`, which is gitignored, so nothing it downloads enters the repository, whereas the catalog rebuild writes the station table the package ships, which [Inside the Station Catalog](../sources/stations.md) describes in full.

<!-- tidemark-tasks-data -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run data:browse` | `data:browse` | *Open Hamilton's experiment viewer over every run `tidemark run` recorded under `data/runs/`* |
| `mise run data:catalog` | `data:catalog` | *Rebuild the station catalog from the services that publish the gauge metadata* |
| `mise run data:clean` | `data:clean` | *Remove everything under `data/` except `data/provided/`, `data/runs/`, and `.gitkeep`* |
| `mise run data:fetch:gauges` | `data:fetch:gauges` | *Fetch each gauge's water level series from the NERACOOS ERDDAP into `data/gauges/`, or only the gauges named after `--`* |
| `mise run data:fetch:swot` | `data:fetch:swot` | *Fetch every SWOT pass within reach of a gauge from PO.DAAC's archive into `data/swot/`, beside the table of their samples* |
| `mise run data:login` | `data:login` | *Log in to NASA Earthdata once, saving a login typed at the prompt to `~/.netrc`* |
| `mise run data:schedule` | `data:schedule` | *Rebuild the pass schedule the package ships from the passes under `data/swot/`* |

<!-- /tidemark-tasks-data -->

### Docs

The `docs:` group rewrites every region a page takes from a declaration the repository already carries. That covers the region on [The Command Line](commands.md), which reads each subcommand out of the package, and the tables on this page, which read each task out of the listing `mise` keeps from the frontmatter every task declares.

<!-- tidemark-tasks-docs -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise render` | `docs:render` | *Render each page's tables and footnotes from the declarations* |

<!-- /tidemark-tasks-docs -->

### GitHub Actions

The `gha:` group holds the GitHub-side plumbing, which is why no task in it carries an alias. The workflows run `gha:cut`, `gha:prune`, and `gha:summarize` on the runner, whereas `gha:sync:labels` and `gha:sync:rulesets` apply a registry to the repository and run by hand once a maintainer has approved the change.

<!-- tidemark-tasks-gha -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise run gha:cut` | `gha:cut` | *Create, refresh, or deny the draft for the manifest's version* |
| `mise run gha:prune` | `gha:prune` | *Delete the Actions cache entries newer workflow runs replaced* |
| `mise run gha:summarize` | `gha:summarize` | *Write a workflow step summary and exit with its gate verdict* |
| `mise run gha:sync:labels` | `gha:sync:labels` | *Sync the GitHub labels to the registry at `.github/labels.toml`* |
| `mise run gha:sync:rulesets` | `gha:sync:rulesets` | *Apply the rulesets and the repository settings they leave out* |

<!-- /tidemark-tasks-gha -->

### Locks

The `lock:` group keeps `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script declaring its own dependencies in step with the manifests they resolve. Neither task declares the files it reads, so both run every time rather than being skipped as already current.

<!-- tidemark-tasks-lock -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise lockfile` | `lock:check` | *Verify every lockfile is in sync with its manifest* |
| `mise relock` | `lock:sync` | *Re-resolve every lockfile against its manifest* |

<!-- /tidemark-tasks-lock -->

### Python

The `py:` group is the inner loop, covering the test suite, the list of test names the suite collects, the suite under coverage, and the formatter in both its rewriting and its reporting modes. Every task here carries a one-word alias.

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

The `repo:` group holds the gates, the coverage total, and the version bump that starts each week's release. `repo:audit` checks the invariants no other gate covers, `repo:verify` runs the full local sweep that mirrors what GitHub Actions runs on a pull request, and `repo:tally` pools both suites' coverage into the whole number the README badge reads. `repo:bump` moves the version in `pyproject.toml` to the next minor release (*`0.2.0` to `0.3.0`*) and writes the same version into `uv.lock` and `CITATION.cff`. The citation also records the date that release ships, which the task reads from the due date of the release's milestone on GitHub (*`0.3` for `0.3.0`*), so until that milestone has a due date the task changes no file.

<!-- tidemark-tasks-repo -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise audit` | `repo:audit` | *Audit the pins, the registries, the gates, and the task tree* |
| `mise bump` | `repo:bump` | *Move the version to the next minor release wherever it is written* |
| `mise tally` | `repo:tally` | *Print the pooled coverage total the README badge reads* |
| `mise verify` | `repo:verify` | *Run the full local CI sweep* |

<!-- /tidemark-tasks-repo -->

### Site

The `site:` group builds, serves, and checks the VitePress site under `docs/`, covering the production build the `🌊 Pages` workflow deploys, the dev server, and the site's own suite. The checks `mise verify` runs beside the package's are the link, lint, type, and unused-code sweeps, and a read of the built pages confirming every drawing takes its colors from the site's own stylesheet in both color schemes.

<!-- tidemark-tasks-site -->

| **Run** | **Task** | **What It Does** |
|---|---|---|
| `mise build` | `site:build` | *Build docs/ into docs/.vitepress/dist, which the Pages workflow deploys* |
| `mise run site:cover` | `site:cover` | *Run the site suite under coverage, failing below the 95% thresholds* |
| `mise draw` | `site:draw` | *Write each drawing a page embeds to docs/pages/figures/ from the module that draws it* |
| `mise run site:install` | `site:install` | *Install the site's dependencies against the frozen lockfile* |
| `mise linkcheck` | `site:linkcheck` | *Check every link and fragment written into the built site, the README, and the contributing guide against what exists* |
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
