# Reproducibility and Repository Shape

The repository is graded on whether a peer can reproduce its results from the command line, end to end, six months from now, and the same bar is what makes it worth handing to the stakeholder after the semester. This file holds what the repository carries, how a dependency and a data file arrive, where every cache lives, what the task tree promises, and how the promise is proven from a fresh clone.

## The Repository's Contents

```
tidemark/
├── .claude/            The project instructions, the agent references under docs/, the
│                       skills, the draft lint and the prose rules it reads, the hook
│                       modules each editing tool call runs through, and the advisory
│                       table and grammar query they read
├── .github/            Workflows, the action manifest, the label registry, the release-notes
│   │                   categories, the rulesets, the code owners, and the issue and
│   │                   pull request templates a teammate filing in the browser starts from
│   ├── README.md       About, aims, quickstart, development, the site's sections, attribution
│   └── CONTRIBUTING.md The path a change takes from issue to weekly release
├── .gitattributes      Checks every text file out with LF line endings, and marks
│                       each lockfile generated so a diff collapses it
├── .mise/              Tool pins, the cache environment, the doctor checks, and the hook
│                       routing task and the workspace linking task in config.toml, the
│                       lockfile, and the task tree under tasks/
├── .gitignore          The venv, .cache/, and everything under data/
├── CITATION.cff        The citation, its version, authors, and license
├── LICENSE.md          The MIT License text
├── pyproject.toml      The manifest, the dev group, and the tool tables
├── uv.lock             The locked resolution a reader's uv sync installs
├── data/               Fetched and stakeholder-provided inputs and the record of each
│                       run, gitignored past its .gitkeep
├── docs/               The site, meaning the pages under pages/ with the committed
│                       drawings under pages/figures/, the badge and logo assets, and the
│                       site's own tooling
├── src/tidemark/       The namespace package, one subpackage per pipeline stage as each lands
└── tests/              The suite, its conftest and common/ helpers, and its fixtures/
```

The package layout beneath `src/tidemark/` lives at `python-style.md` → Package Layout, and the suite's shape at `testing.md`.

## The Manifest

`pyproject.toml` is the one manifest, and `uv.lock` beside it is what a reader's `uv sync` installs.

| **Table** | **Holds** |
|---|---|
| `[project]` | The name, the version the weekly release bumps, `readme` naming `.github/README.md`, `requires-python`, and the runtime dependencies |
| `[project.scripts]` | `tidemark`, pointing at the cyclopts `App` in `tidemark.cli` |
| `[project.urls]` | `Documentation`, `Homepage`, and `Repository`, the labels the [well-known project URLs](https://packaging.python.org/en/latest/specifications/well-known-project-urls/) specification normalizes |
| `[dependency-groups].dev` | The formatter, the test tools, `coverage` for the total the `🌊 Pages` workflow publishes, `pyyaml` for the audit and its test, `tree-sitter` beside `tree-sitter-bash` for the grammar the hooks read a command through, and `apache-hamilton[experiments]` for the viewer `data:browse` opens, every one of which a task or a workflow runs through `uv run` |
| `[tool.coverage.report]` | `fail_under = 95`, the project gate `py:coverage` enforces, `precision = 2` so the gate compares the total to two decimals, and `show_missing` so a local run names the uncovered lines |
| `[tool.coverage.run]` | Branch coverage over `.claude/drafts`, `.claude/hooks`, and `src/tidemark`, with the data file under `.cache/coverage/` |
| `[tool.hatch.build.targets.sdist]` | `only-include` naming the tracked top-level paths, so the archive carries the package, the tests, the hooks the tests import, the tasks, and the workflows without the caches or `data/` from any working tree. Hatchling adds the readme, the license, `pyproject.toml`, and `.gitignore` on its own |
| `[tool.hatch.build.targets.wheel]` | The package path, so the editable install finds a namespace package |
| `[tool.prose]` and `[tool.prose.imports]` | The formatter's target version and the first-party package name |
| `[tool.pytest]` | The strict options, the registered marks, the cache path, and `pythonpath` naming `.claude` so `hooks` imports without an install, per `testing.md` |

A dependency lands as follows:

1. Edit the array directly, adding the bare unpinned name in its alphabetical position, because `uv add` writes a lower-bound specifier onto the entry and appends out of order, and `uv.lock` carries the resolved version
2. Run `mise relock` to reconcile `uv.lock` and `.mise/mise.lock` in one pass
3. Run `mise x -- uv sync` when the environment does not yet carry the new dependency
4. Commit the manifest and the lockfile together, because the `🪝 Lockfile` row of `🌊 CI` fails a pull request whose manifest and lockfile disagree

The manifest carries no second formatter or linter, because `prose format` is the house style and `mise check` gates on it, per `python-style.md` → Running the Formatter.

## The Task Tree

The task tree under `.mise/tasks/` is the reproducibility contract, in that every command a reader runs to rebuild a result is a task mise discovers, listed by `mise tasks` and described by its own frontmatter. `mise ci` runs every check a pull request runs, and those rows are the same tasks run one per row, per `ci.md`.

| **Task** | **Alias** | **Runs** |
|---|---|---|
| `data:browse` | | Hamilton's experiment viewer over every run `tidemark run` recorded under `data/runs/`, which stops with a message when no run is recorded yet |
| `data:catalog` | | `tidemark catalog`, which rebuilds the shipped station catalog, and reports its drift from the services under `--check` |
| `data:clean` | | `tidemark clean`, which removes every entry under `data/` except `data/provided/`, `data/runs/`, and `.gitkeep`, after a prompt that `mise run --yes data:clean` answers |
| `data:gauges` | | `tidemark fetch gauges`, which fetches each gauge's water level series from the NERACOOS ERDDAP into `data/gauges/`, one directory per gauge and span, skipping each one whose `manifest.json` still matches |
| `data:login` | | `tidemark login`, which reads the Earthdata login from `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair, or `~/.netrc`, and saves the username and password typed at its prompt to `~/.netrc` |
| `docs:render` | | Rewrites each block a page renders from one of the package's declarations, and under `--check` writes no page, prints the lines that have drifted, and exits nonzero |
| `drafts:lint` | | Scans a public-bound draft for a local path citation, a banned mark, and a banned word, declared inline in `.mise/config.toml` beside the hook task |
| `gha:cut`, `gha:prune`, `gha:summarize` | | The draft cut and the superseded cache entries, which the workflows run on the runner's own `python3`, and the step summary, which they render through `uv run --exact --locked --script` |
| `gha:labels`, `gha:rulesets` | | The label and ruleset registries applied to the repository, each a GitHub mutation that waits for approval |
| `hooks:hook` | | Routes one Claude Code payload from standard input to its hook module, declared inline in `.mise/config.toml` and reached from a `.claude/hooks/hook.sh` whose bytes differ from this checkout's copy, with the checkout that payload belongs to |
| `lock:check` | `mise lockfile` | Verifies `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script that declares its own dependencies against their manifests, every run, since the task declares no `sources` to skip on |
| `lock:sync` | `mise relock` | Re-resolves every lockfile, `uv.lock` and each script's lockfile through `uv lock --no-locked`, and `docs/bun.lock` through `bun install --lockfile-only`, which writes the lockfile and installs nothing |
| `py:check` | `mise check` | `prose check` over `.claude`, `.mise/tasks`, `src`, and `tests`, as annotations under GitHub Actions |
| `py:coverage` | `mise coverage` | The suite under coverage, failing below `fail_under` and forwarding any further arguments to pytest |
| `py:format` | `mise format` | `prose format` over the paths `py:check` reads, forwarding flags such as `--diff` |
| `py:test` | `mise test` | The suite, forwarding any further arguments to pytest |
| `py:total` | `mise total` | Prints the last coverage run's project total as the whole number the README badge reads |
| `repo:audit` | `mise audit` | The parity, registry, gate, manifest, and task checks |
| `repo:ci` | `mise ci` | `lock:check`, `py:check`, `py:coverage`, `repo:audit`, and the site's `site:build`, `site:coverage`, `site:cruft`, `site:links`, `site:lint`, `site:served`, and `site:typecheck` |
| `site:build` | `mise build` | `vitepress build` over `docs/`, which the `🌊 Pages` workflow deploys and which fails on a dead link between pages |
| `site:coverage` | | The site's Vitest suite under coverage, failing below 95% on statements, branches, functions, or lines |
| `site:cruft` | `mise cruft` | knip over the site's unused files, exports, and dependencies and its import cycles |
| `site:dev` | `mise dev` | The VitePress dev server over `docs/` |
| `site:install` | | `bun install --frozen-lockfile --ignore-scripts` followed by `bun prune`, which every other `site` task depends on, and which takes no alias because `mise install` is mise's own command |
| `site:links` | `mise links` | lychee over the built site with no network, checking every link, asset, and heading fragment against the files the build wrote |
| `site:lint` | | Oxlint over the site's TypeScript |
| `site:served` | `mise served` | Reads the built site and holds every drawing in it to the sheet served beside it |
| `site:test` | | The site's Vitest suite, forwarding any further arguments |
| `site:typecheck` | `mise typecheck` | `tsc` over the site's TypeScript |
| `workspace:link` | | Links a worktree's `hooks`, `settings.json`, and `skills` into a `.claude` directory above the worktrees, so a session started there reads them |

- Every operation runs through its task, passing any further arguments after the task name (*`mise test -- -m network`, `mise format -- --diff`*), because the `[env]` block in `.mise/config.toml` routes every cache under `.cache/` and sets `UV_LOCKED` only under mise. A command with no task behind it runs as `mise x -- <command>`, whereas a bare `uv run pytest` writes `.hypothesis/` and `__pycache__/` beside the source and rewrites a `uv.lock` that lags the manifest rather than refusing it
- An operation run by hand more than once becomes a task, or an argument an existing task forwards, in the change that needed it. The tasks built first are the ones that shorten the local loop and the ones a workflow or a remote run calls, since a CI row and a laptop then run the same command
- A data fetch is a task under `.mise/tasks/data/` rather than a function's side effect, and from then on a function reads a file that task already produced
- The site's tools install only from `docs/bun.lock`, in that `site:install` passes `--frozen-lockfile` and then runs `bun prune`, which removes a package the lockfile no longer names the way `--exact` does for a `uv run`, and every site task runs its tool from `docs/node_modules/.bin`, so a tool the lockfile lacks stops the task. No task runs `bunx`, because `bunx` downloads the newest release of a missing tool, and `bunx --no-install`, measured on bun 1.4.2, still runs the copy an earlier download left in bun's temporary directory. `repo:audit` fails a task that runs `bunx` or installs without the flag. `docs/bunfig.toml` sets `ignoreScripts`, so no install runs a package's install script, a `bun add` typed by hand included, where the `--ignore-scripts` flag on `site:install` covers that task alone
- A fetch task declares its `sources` and `outputs` where the whole fetch is current or stale at once, so mise skips it while the files it wrote are newer than its inputs, and `mise run --force` refetches. A fetch whose every station and span counts as current on its own, such as `data:gauges`, declares neither and leaves its command to skip each directory whose request is unchanged. The subcommand the task runs calls `Store.prepare` in `tidemark.storage.cache` on the directory it fills before writing, so a changed request empties that directory rather than mixing two requests' files in it. The request it passes is a subclass of `Request` in the same module, whose docstring sets out what a field may hold, and `prepare` raises `TypeError` on a value that is neither a JSON type nor a date before it removes anything
- A fetch task names the product, the bounding box, the date range, and the path it writes in its own body, and the page carrying the figure it feeds names the task, per `docs-site.md` → The Rules a Page Keeps
- A bash task is config with zero comments beyond its `#MISE` frontmatter, shaped per `bash-style.md`. A Python task script carries a `.py` suffix that mise strips from the task name, so the formatter formats and lints it, and it opens on its `# MISE` frontmatter beneath the shebang and then a module docstring like any other module

## Caches

Every tool that writes a cache writes it under `.cache/<tool>/`, which `.gitignore` covers in one line, so nothing else lands in the tree.

| **Tool** | **Path** | **Set Where** |
|---|---|---|
| pytest | `.cache/pytest/` | `[tool.pytest].cache_dir` in `pyproject.toml` |
| coverage | `.cache/coverage/data` | `[tool.coverage.run].data_file` |
| The formatter | `.cache/prose/` | `PROSE_CACHE_DIR` in the mise `[env]` block |
| The interpreter's bytecode | `.cache/pycache/` | `PYTHONPYCACHEPREFIX` in the mise `[env]` block |
| Node's compiled modules | `.cache/node/` | `NODE_COMPILE_CACHE` in the mise `[env]` block |
| Hypothesis | `.cache/hypothesis/` | `HYPOTHESIS_STORAGE_DIRECTORY` in the mise `[env]` block |
| Hamilton | `.cache/hamilton/` | The driver's `with_cache` path in `tidemark.pipeline` |
| The advisory ledger | `.cache/ledger/` | `HOOKS_STATE_DIR` in the mise `[env]` block |
| Bun's packages | `.cache/bun/` | `[install.cache].dir` in `docs/bunfig.toml` |
| VitePress | `.cache/vitepress/` | `cacheDir` in `docs/.vitepress/config.ts` |
| Vitest | `.cache/vitest/` | `cacheDir` in `docs/.vitepress/vitest.config.ts` |
| tsc's build info | `.cache/tsc/` | `--tsBuildInfoFile` in `.mise/tasks/site/typecheck` |
| The site's coverage reports | `.cache/coverage/site/` | `coverage.reportsDirectory` in `docs/.vitepress/vitest.config.ts` |

The settings below hold a machine to the pinned toolchain, where the `[tool.uv]` table in `pyproject.toml` applies with or without mise and the rest apply only under it:

| **Setting** | **Where** | **What It Does** |
|---|---|---|
| `python-preference = "only-system"` beside `python-downloads = "never"` | `[tool.uv]` | *uv builds on the interpreter mise pins or stops with an error, and never downloads one of its own* |
| `required-version` | `[tool.uv]` | *A uv other than the release mise pins stops at uv's own error, and `repo:audit` compares the two pins* |
| `build-constraint-dependencies` | `[tool.uv]` | *Pins the packages hatchling itself depends on, which are resolved at build time outside `uv.lock`, each an exact version `repo:audit` checks and `uv.lock` records under `build-constraints`* |
| `UV_LOCKED = "1"` | `[env]` | *Every `uv run` and `uv sync` refuses a `uv.lock` that lags the manifest rather than rewriting it, which `lock:sync` lifts with `--no-locked`, and the hooks never read the lockfile at all, since `hook.sh` starts `.venv/bin/python` itself and the `hooks:hook` task runs `uv run --no-sync`* |
| `locked = true` | `[tool_config]` in `.mise/config.toml` | *`mise install` takes each tool from the address and checksum `.mise/mise.lock` records for the platform and stops where the lockfile has none, rather than resolving the tool through an API, so a machine on a platform the lockfile does not record waits on that platform being added with `mise lock --platform <name>`, and a deleted lockfile is rebuilt with `mise lock` before `mise relock`, since the relock runs tools that `locked = true` will not resolve without an entry* |

There is no `.python-version`, because the pin lives in `.mise/config.toml` and `requires-python` in the manifest.

## The Pipeline DAG

Every stage after the fetch is an [Apache Hamilton](https://hamilton.apache.org/) node, meaning a function whose parameters name its inputs, declared in the subpackage of what it produces and driven from `tidemark.pipeline`. The run order therefore comes out of the functions rather than out of a written order, and the content-addressed cache under `.cache/hamilton/` reruns only a node whose code or inputs changed. A node that returns a frame may keep its result as Parquet, since a polars table reads back out of one carrying the columns and the types the node produced, and the frames a reader opens by name are written to their `data/` paths through `@save_to.parquet`, so the derived layer is the cache's own output rather than a second write. The seam sits at the fetch, in that a fetched file's cache is `data/` itself, skipped by the task's `sources` and `outputs`, so the graph begins at the first node that reads a cached file. A node that reads a file the graph did not write, or that delegates its work to a helper, sets its caching to `RECOMPUTE`, because Hamilton takes a node's fingerprint from that node's own source alone, so it runs on every run and makes each node reading its result run again whenever that result moves. Every analytic choice is a field of `PipelineConfig` in `tidemark.pipeline.config`, a [Pydantic](https://docs.pydantic.dev/) model with `extra="forbid"` that nodes take as `config`, so a threshold is one named field with a docstring rather than a literal.

| **Layer** | **Form** | **Why** |
|---|---|---|
| The station catalog | A Parquet table the package ships, rebuilt by `mise run data:catalog` and checked for drift by the same task under `-- --check` | *One format across every table the project writes, with each column carrying its own type so a station id keeps its leading digits* |
| Fetched SWOT passes | One NetCDF per pass, cut to the box and the variable list by [PO.DAAC](https://podaac.jpl.nasa.gov/)'s Harmony subsetter | *The file NASA sent, with its attributes and flag meanings intact* |
| Fetched gauge and reference series | Parquet per station and span | *The services stream CSV and JSON, so Parquet is the first binary form* |
| Every derived frame | Parquet, beginning with the table of every SWOT sample inside the box | *Every later step filters a frame by station and flag rather than slicing a grid* |

Each fetched directory carries a `manifest.json` naming the request that produced it, so a changed box or variable list regenerates the directory rather than mixing two requests. A single Zarr store over the passes was weighed and set aside, because the consumers are point queries around gauges rather than array slices, and it would trade the per-pass provenance for a tenth of a second on an open that already takes two seconds.

`Graph.shape` describes the declared steps, the steps each one reads, and what each one returns, which `docs:render` writes to `docs/.vitepress/lib/shared/graph.json` for the site to draw on the methods page. The drawing therefore follows the functions the same way the run order does, so a step added to a stage module reaches the page and a step removed leaves it, and `repo:audit` fails the row where the file has drifted from the package.

## Data Access

| **Source** | **Arrives Through** | **Credential** | **Lands Under** |
|---|---|---|---|
| SWOT granules | `earthaccess`, with `mise run data:login` checking a typed credential against Earthdata and then writing the `urs.earthdata.nasa.gov` entry itself at the path `earthaccess.auth.netrc_path()` returns, so later fetches skip the prompt | *A free NASA Earthdata account, read from `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair, or `~/.netrc` in that order, never entering the repository, the `[env]` block, or a task file* | `data/` through a fetch task |
| The gauge records | The NERACOOS ERDDAP through `erddapy` where a station publishes there, or the stakeholder's files placed by hand at the path the site's From a Fresh Clone page names | *None, or the stakeholder's handoff* | `data/`, never committed, with that page saying how to obtain a provided file and where to place it |
| The NOAA CO-OPS reference records | The public data API through a fetch task | *None* | `data/` |

A sample cleansed of anything the stakeholder has not cleared may be committed under `tests/<subpackage>/fixtures/` where a test needs a real shape to read, kept small enough that a reviewer can read it, per `testing.md`.

## The README

The README carries the quick hits a reader needs before cloning, and the site under `docs/` does the explaining, so a fact a page states in full reaches the README as a link to that page rather than as a second copy. Its sections land in this order:

1. **About**, a statement of what the project tests in the stakeholder's own vocabulary, which gauges it compares against which standard, and one sentence on what the site explains
2. **Aims**, the framing paragraph and a numbered list of the questions the work puts to the data, in the order it answers them, each claim resting on a study carrying its footnote per `CLAUDE.md` → Citing a Study
3. **Quickstart**, meaning the clone, `mise install`, the first command, and `mise doctor project`, with nothing assumed beyond mise and a pointer to the mise installation page, then a link to the site's From a Fresh Clone page for the checks, the login, and the data directory
4. **Development**, naming `mise ci` and the tasks reached for most, and pointing at `.github/CONTRIBUTING.md` for the workflow and the checks a pull request runs
5. **Documentation**, one row per section of the site, linking to its overview
6. **Results**, once the first finding lands, one sentence per finding linking to the site page that presents it, since the figure, the task that reproduces it, and its interpretation live on the site under `writing-style.md` → Results Prose
7. **Attribution**, citing every data source, the stakeholder, and the instructor

A README instruction is a command a reader pastes, so it is exact. A link from the README into the site takes the deployed address (*`https://tidemark.fyi/reproduce/clone`*), because GitHub shows a relative link to a page's Markdown as that file's source rather than as the page. No row checks such a link, since `site:links` runs with no network, so renaming a page takes a search of the README for its old address.

## Never in the Repository

| **Never Committed** | **Why** | **Mechanism** |
|---|---|---|
| A notebook | The class rules `.ipynb` files out for projects | *Prototyping happens in a scratch file under a `mktemp -d` directory, and the answer lands as a function* |
| Data | GitHub warns at 50 MB and blocks a file over 100 MB, and a stakeholder's record must never sit in history | *`data/` is gitignored past its `.gitkeep` and filled by tasks and by the record `tidemark run` keeps* |
| A credential | The Earthdata login belongs to the reader | *The file `earthaccess.auth.netrc_path()` names, or an environment variable the site's From a Fresh Clone page names, with `.dodsrc` and `.urs_cookies` gitignored because `earthaccess` writes both under the home directory and copies the first into the working directory on Windows* |
| Build output and caches | A rerun regenerates them | *`.venv/` and `.cache/` are gitignored from the first commit* |
| A paper's PDF | The DOI its entry in `docs/references.bib` carries resolves to the publisher's page, and a paywalled paper's license bars redistributing it | *The parent-level `docs/papers/`, outside every clone, so no ignore rule is needed* |

A large file committed by accident is removed from history rather than merely deleted, which is the expensive lesson the class warns about.

## The Six-Month Rule

Before a release is called ready, prove it reproduces from nothing:

1. Clone the repository into a fresh temporary directory outside the workspace
2. Unset `FORCE_COLOR`, `CLICOLOR`, and `COLORTERM` and set `TERM=dumb`, so the scratch shell prints the way the runner does
3. Run `mise trust`, so the clone's config is trusted under mise's paranoid mode too, where every non-global config needs explicit trust
4. Run the README's quickstart under `mise x --`, since the scratch shell has not activated mise, then `mise ci`
5. Once the data tasks exist, run them and the subcommands the README names, and diff the regenerated `docs/pages/figures/` against the committed ones

```bash
scratch=$(mktemp -d /tmp/tidemark-<issue>-repro.XXXXXX)
git clone https://github.com/nucapstone/tidemark.git "$scratch/repo"
cd "$scratch/repo" && unset FORCE_COLOR CLICOLOR COLORTERM && export TERM=dumb
mise trust && mise install && mise x -- uv run tidemark && mise ci
```

The runner sets none of the color variables, whereas the agent's shell exports `FORCE_COLOR=3`. `rich`'s `Console.is_terminal` returns true whenever `FORCE_COLOR` is non-empty, even for a console writing into a buffer, so a console built without `color_system=None` writes escape codes the runner never prints. `no_color=True` alone removes the color and keeps the bold, so a snapshot recorded in that shell holds bold codes the runner's output lacks. `TERM=dumb` in turn stops `rich` from choosing a color system when a command writes to a real terminal. Paste the block whole, because an `unset` applies only to the commands that follow it in the same shell. The clone is a full install of both toolchains, so `rm -rf "$scratch"` runs once its result is reported, per `.claude/docs/git-workflow.md` → Clearing Scratch.

`mise doctor project` serves a different purpose, in that it reports whether the machine in front of a teammate meets the requirements a clone carries, one check per requirement declared under `[doctor.checks]` in `.mise/config.toml`. It stays out of the block above on purpose, because the Earthdata check finds no credential in a scratch shell and would stop the chain at its first failure. Run it separately when the question is what a machine lacks rather than whether the repository reproduces.

The faces a figure is drawn in ship with the package, so a regenerated figure matches the committed one, and a figure that differs in data, layout, or typeface fails, leaving the README or the task as what needs fixing. This check runs inside `/build` → Step 13: Verify and again in `/deliver` before the PR opens, because a clone that reproduces is what the instructor and the stakeholder both read.
