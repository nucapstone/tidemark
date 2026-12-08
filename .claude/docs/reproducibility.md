# Reproducibility and Repository Shape

The repository is graded on whether a peer can reproduce its results from the command line, end to end, six months from now, and the same bar is what makes it worth handing to the stakeholder after the semester. This file holds what the repository carries, how a dependency and a data file arrive, where every cache lives, what the task tree promises, and how the promise is proven from a fresh clone.

## The Repository's Contents

```
tidemark/
├── .claude/            The project instructions, the agent references under docs/, the
│                       skills, the hook modules each editing tool call runs through, and
│                       the advisory table and grammar query they read
├── .github/            Workflows, the action manifest, the settings file holding the label
│   │                   registry and the rulesets, the release-notes categories, the code
│   │                   owners, and the issue and pull request templates a teammate filing
│   │                   in the browser starts from
│   ├── README.md       About, where to start, attribution
│   └── CONTRIBUTING.md The path a change takes from issue to release
├── .gitattributes      Checks every text file out with LF line endings, and marks
│                       each lockfile generated so a diff collapses it
├── .mise/              Tool pins, the cache environment, the doctor checks, and the
│                       hooks:hook and drafts:lint tasks in config.toml, the lockfile,
│                       the tidemark script under bin/ with its prose and pytest copies,
│                       and the task tree under tasks/, which holds workspace/link
├── .gitignore          The venv, .cache/, and everything under data/
├── CITATION.cff        The citation, its authors, license, and repository address
├── LICENSE.md          The MIT License text
├── bun.lock            The locked resolution the site's install reads
├── bunfig.toml         The release-age window Bun holds a new release back for
├── package.json        The site's manifest, with docs/kit as its workspace
├── pyproject.toml      The manifest, the dev group, and the tool tables
├── uv.lock             The locked resolution a reader's uv sync installs
├── data/               Fetched and stakeholder-provided inputs and the record of each
│                       run, gitignored past its .gitkeep
├── docs/               The site, meaning the pages under pages/ with the committed
│                       drawings under pages/figures/, the badge and logo assets, and
│                       the site's own tooling
├── src/tidemark/       The namespace package, its subpackages in groups by subject, with
│                       the annotated bibliography and the declaration of each license
│                       and each source's terms beside the modules that read them
└── tests/              py/ holding the Python suite, its conftest files and common/
                        helpers, and its fixtures/, and site/ holding the site's TypeScript
                        suite
```

The repository root holds only the files a tool requires there, meaning the manifests and their lockfiles, git's `.gitattributes` and `.gitignore`, the citation, and the license, because every other file at the root is one a reader passes before reaching the code. The README and the templates sit under `.github/`, the version pins in `.mise/config.toml`, and each tool's configuration beside the code it governs, in a `config/` folder where the tool's own setting reaches it, split per folder where that code spans several, so the site's `vitest.config.ts`, `knip.ts`, and `.oxlintrc.json` sit under `docs/.vitepress/config/`, beside `tsconfig.json`, which stays for the reason `typescript-style.md` → One Folder per Feature gives, whereas a tool that reads a table of a manifest keeps its settings there, as the Python tools do in `pyproject.toml`'s `[tool.*]` tables and Stylelint does under its key of `package.json`.

The package layout beneath `src/tidemark/` lives at `python-style.md` → Package Layout, and the suite's shape at `testing.md`.

## The Manifest

`pyproject.toml` is the one manifest, and `uv.lock` beside it is what a reader's `uv sync` installs.

| **Table** | **Holds** |
|---|---|
| `[project]` | The name, the version each release bumps, `readme` naming `.github/README.md`, `requires-python`, the runtime dependencies, and the keywords `gha:sync:rulesets` sends as the repository's topics |
| `[project.scripts]` | `tidemark`, pointing at the cyclopts `App` in `tidemark.tooling.cli` |
| `[project.urls]` | `Documentation`, `Homepage`, and `Repository`, the labels the [well-known project URLs](https://packaging.python.org/en/latest/specifications/well-known-project-urls/) specification normalizes |
| `[dependency-groups].dev` | The formatter, the test tools, `minijinja` for the summary templates the audit's `TemplateCheck` reads, `coverage` for the pooled total the `🌊 Pages` workflow publishes and for the path of the HTML report's stylesheet, which `tidemark.site.docs.inventory` reads out of `[tool.coverage.html]`, `ast-grep-py` for the bash grammar the hooks read a command through, which moves only with its releases, and `apache-hamilton[experiments]` for the viewer `data:browse` opens and the suite reads each saved table through, every one of which a task or a workflow runs through `uv run` |
| `[tool.coverage.html]` | The directory under `.cache/coverage/` the HTML report takes, the stylesheet `docs:render` writes from the palette, and a title naming the commit `COMMIT` carries |
| `[tool.coverage.json]` | The JSON summary beside the HTML report, which `repo:tally` pools with the site's |
| `[tool.coverage.report]` | `fail_under = 95`, the project gate `py:cover` enforces, `include_namespace_packages` so a module no test imports counts against it, `precision = 2` so the gate compares the total to two decimals, and `show_missing` so a local run names the uncovered lines |
| `[tool.coverage.run]` | Branch coverage over `.claude/hooks` and `src/tidemark`, with the data file under `.cache/coverage/` |
| `[tool.hatch.build]` | `dev-mode-dirs` naming `.claude` and `.mise/tasks/gha` beside `src`, so the editable install also puts `hooks` on the path of every interpreter of the environment, and `task_io.py`, the module holding the input and output the GitHub tasks share, on the environment's path for the tests, for every task that does not sit beside it, and for the audit's `TemplateCheck`, which is why `tidemark.tooling.repo.workflows` imports only inside a checkout. The wheel target reads it from this table, which is where the hatch schema on SchemaStore declares it |
| `[tool.hatch.build.targets.sdist]` | `only-include` naming the tracked top-level paths, so the archive carries the package, the tests, the hooks the tests import, the tasks, and the workflows without the caches or `data/` from any working tree. Hatchling adds the readme, the license, `pyproject.toml`, and `.gitignore` on its own |
| `[tool.hatch.build.targets.wheel]` | The package path, so the editable install finds a namespace package |
| `[tool.hatch.build.targets.wheel.force-include]` | `.cache/hatch/tidemark.start` mapped to `tidemark.start` at the root of the wheel, which installs it in `site-packages`, the editable install's wheel and the standard one alike, where `site` calls the entry point it names in every interpreter of the environment |
| `[tool.hatch.build.targets.wheel.hooks.version]` | The `path` and the `template` hatchling's `version` hook writes before each wheel build, the template holding the one line `tidemark.tooling.startup.imports:start` and no `version` field, so the startup entry point is declared in the manifest alone |
| `[tool.prose]`, `[tool.prose.imports]`, `[tool.prose.rules.align-colons]`, and `[[tool.prose.overrides]]` | The formatter's target version, the first-party package names, unpadded docstring entries, and the 3.14 target the runner's scripts keep, per `python-style.md` → Configured Divergences |
| `[tool.pytest]` | The strict options, the registered marks, the cache path, the workers the suite runs on, and `pythonpath` naming `.claude` ahead of `tests/py`, whose `tests/py/hooks/` would otherwise shadow the hooks, per `testing.md` |

A dependency lands as follows:

1. Edit the array directly, adding the bare unpinned name in its alphabetical position, because `uv add` writes a lower-bound specifier onto the entry and appends out of order, and `uv.lock` carries the resolved version
2. Run `mise relock` to reconcile `uv.lock` and `.mise/mise.lock` in one command
3. Run `mise x -- uv sync` when the environment does not yet carry the new dependency
4. Commit the manifest and the lockfile together, because the `🪝 Lockfile` row of `🌊 CI` fails a pull request whose manifest and lockfile disagree

The manifest carries no second formatter or linter, because `prose format` is the house style and `mise lint` gates on it, per `python-style.md` → Running the Formatter.

## The Task Tree

The task tree under `.mise/tasks/` is the reproducibility contract, in that every command a reader runs to rebuild a result is a task mise discovers, listed by `mise tasks` and described by its own frontmatter. `mise verify` runs every check a pull request runs, and those rows are the same tasks run one per row, per `ci.md`.

The site's **[The Tasks](https://tidemark.fyi/reproduce/tasks)**, which `docs:render` writes into `docs/pages/reproduce/tasks.md` from each task's own frontmatter, names every task beside its alias and what it runs, and `mise tasks --hidden` adds the hidden tasks the page leaves out.

- Every operation runs through its task, passing any further arguments after the task name (*`mise test -- -m network`, `mise format -- --diff`*), because the `[env]` block in `.mise/config.toml` routes every cache under `.cache/` and sets `UV_LOCKED` only under mise. A command with no task behind it runs as `mise x -- <command>`, whereas a bare `uv run pytest` writes `__pycache__/` beside the source and rewrites a `uv.lock` that lags the manifest rather than refusing it
- An operation run by hand more than once becomes a task, or an argument an existing task forwards, in the change that needed it. The tasks built first are the ones that shorten the local loop and the ones a workflow or a remote machine calls, since a CI row and a laptop then run the same command
- A data fetch is a task under `.mise/tasks/data/` rather than a function's side effect, and from then on a function reads a file that task already produced
- The site's tools install only from `bun.lock`, in that `site:install` passes `--frozen-lockfile` and then runs `bun prune`, which removes a package the lockfile no longer names the way `--exact` does for a `uv run`, and every site task runs its tool from `node_modules/.bin`, so a tool the lockfile lacks stops the task. The install ends by writing `node_modules/.installed`, the output mise compares its `sources` against, so mise skips it in a checkout until `package.json`, `docs/kit/package.json`, `bun.lock`, or the task file is written again, or until `node_modules` goes missing, while `mise run --force site:install` installs regardless. No task runs `bunx`, because `bunx` downloads the newest release of a missing tool, and `bunx --no-install`, measured on bun 1.4.2, still runs the copy an earlier download left in bun's temporary directory. `repo:audit` fails a task that runs `bunx` or installs without the flag. `NPM_CONFIG_IGNORE_SCRIPTS` in the mise `[env]` block has Bun skip each package's install script on every install, a `bun add` typed by hand included, where the `--ignore-scripts` flag on `site:install` covers that task alone
- A fetch task first seeds what its store lacks from the newest release the repository has published that carries its tars, one Zstandard tar per source and, for each SWOT file, one holding its manifest beside one per cycle, whole or in pieces and each downloaded from whichever release carries it, since a release's data can span several releases and a published release is never deleted, as `release.md` → The Release's Data sets out. It moves in each NOAA month a station lacks, each SWOT pass `Parts.absent` names, and the OpenStreetMap coastline, the GEOID18 grid, or NGL's table where its directory keeps none, wherever the release's `manifest.json` records the request the fetch sends, a SWOT file only where its directory holds nothing yet or records the same fetch, and seeds nothing under `--refresh` or for the gauges the NERACOOS ERDDAP serves, whereas `--release` seeds from the one release it names, as `release.md` → Seeding a Clone sets out. The Level 3 seed needs no AVISO+ login, which a clone saves through `mise run data:login:aviso` only to fetch the passes the release lacks
- A fetch task declares no `sources` or `outputs` and leaves its command to fetch what it lacks under an unchanged request, since a gauge holding its whole series asks only for the days whose tally on the ERDDAP differs from its own, a NOAA station only for the months its inventory lists that it lacks, that reach past its newest reading, or that NOAA has verified or revised since, and each pass counts as current on its own. The subcommand the task runs calls `Store.prepare` in `tidemark.sources.storage.store` on the directory it fills before writing, so a changed request empties that directory rather than mixing two requests' files in it, where `Store.matches` compares the JSON a manifest parses to rather than its text, so a manifest written with other spacing keeps every file. The request it passes is a subclass of `Request` in the same module, whose docstring sets out what a field may hold, and `prepare` raises `TypeError` on a value that is neither a JSON type nor a date before it removes anything
- A fetch task names in its own body whatever its command does not read from the settings or the station catalog, and the page carrying the figure it feeds names the task, per `docs-site.md` → The Rules a Page Keeps
- A bash task is config with zero comments beyond its `#MISE` frontmatter, shaped per `bash-style.md`. A Python task script carries a `.py` suffix that mise strips from the task name, so the formatter formats and lints it, and it opens on its `# MISE` frontmatter beneath the shebang and then a module docstring like any other module

## Caches

Every tool that writes a cache writes it under `.cache/<tool>/`, which `.gitignore` covers in one line, so nothing else lands in the tree.

| **Tool** | **Path** | **Set Where** |
|---|---|---|
| pytest | `.cache/pytest/` | `[tool.pytest].cache_dir` in `pyproject.toml` |
| coverage | `.cache/coverage/data` | `[tool.coverage.run].data_file` |
| The formatter | `.cache/prose/` | `PROSE_CACHE_DIR` in the mise `[env]` block |
| The interpreter's bytecode | `.cache/pycache/` | `PYTHONPYCACHEPREFIX` in the mise `[env]` block |
| The startup entry point a wheel build writes | `.cache/hatch/` | `[tool.hatch.build.targets.wheel.hooks.version]` in `pyproject.toml` |
| Node's compiled modules | `.cache/node/` | `NODE_COMPILE_CACHE` in the mise `[env]` block |
| Hamilton | `.cache/hamilton/` | The `path` of the `StepCache` adapter `Graph.driver` takes, which `Graph.destination` in `tidemark.analysis.pipeline.graph` moves to the directory `HAMILTON_CACHE_DIR` names |
| The advisory ledger | `.cache/ledger/` | `HOOKS_STATE_DIR` in the mise `[env]` block |
| Bun's packages | `.cache/bun/` | `BUN_INSTALL_CACHE_DIR` in the mise `[env]` block |
| VitePress | `.cache/vitepress/` | `cacheDir` in `docs/.vitepress/config.ts` |
| Vite, building a talk | `.cache/vite/` | `cacheDir` in `docs/classroom/presentations/config/vite.config.ts` |
| Each talk's build | `.cache/presentations/` | `Talk.built` in `tidemark.site.docs.talks` |
| Vitest | `.cache/vitest/` | `cacheDir` in `docs/.vitepress/config/vitest.config.ts` |
| tsc's build info | `.cache/tsc/` | `--tsBuildInfoFile` in `.mise/tasks/site/typecheck` |
| The headless Chromium `site:chromium` installs | `.cache/playwright/` | `PLAYWRIGHT_BROWSERS_PATH` in the mise `[env]` block |
| Playwright Test's output | `.cache/playwright-test/` | `outputDir` in `docs/.vitepress/config/playwright.config.ts` |
| zizmor's responses from GitHub's API | `.cache/zizmor/` | `--cache-dir` in `.mise/tasks/gha/lint` |
| Each release file a pack pins or a seed or a replay downloads, under its SHA-256, removed by a seed only where it no longer reads as its digest, and otherwise kept until a roll publishes a release where neither `packs.json`, that of a tag a replay in the roll's checkout keeps, that in the working tree of any worktree of the clone, nor that `origin/main` holds once the roll fetches it pins it | `.cache/releases/` beside the git directory every worktree shares | `Release.cache` in `tidemark.sources.storage.releases` |
| The pin a check took of each gauge's readings without the digest of each column, beside the fingerprint of the files it read and of the code that took it, one file per series and instant | `.cache/pins/` | `PinnedFiles.path` in `tidemark.sources.storage.store` |
| The digest of each file a check of a folder hashed, beside the size, inode, and modification time it held, one file per folder | `.cache/stamps/` | `Stamps.path` in `tidemark.sources.storage.store` |
| Each preview card a build of the site draws, under the hash of its SVG, its form, and the renderers' pins, kept while a build sharing the folder writes it, beside a folder for each tag a replay builds | `.cache/previews/` | `Cards.under` in `docs/.vitepress/lib/shared/preview/cards.ts` and `Replay.caches` in `tidemark.tooling.repo.replays` |
| The clone, the release's site, the unpacked tree a seed lays in, and the findings of each replay, one directory per tag and one for the working tree | `.cache/replay/` | `Replay.directory` in `tidemark.tooling.repo.replays` |
| The two descriptions a roll drafts and the record of its newest proof where that proof passed, one folder per released milestone, beside the record of the parts every passing proof staged again | `.cache/roll/` | `Rollover.read` and `Rollover.prove` in `.mise/tasks/gha/roll.py` |
| The Python suite's coverage reports and its JUnit XML results | `.cache/coverage/py/` | `[tool.coverage.html].directory`, `[tool.coverage.json].output`, and `--junit-xml` in `.mise/tasks/py/cover` |
| The site's coverage reports | `.cache/coverage/site/` | `coverage.reportsDirectory` in `docs/.vitepress/config/vitest.config.ts` |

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

Every analysis step after the fetch is an [Apache Hamilton](https://hamilton.apache.org/) node, meaning a function whose parameters name its inputs, declared in the subpackage of what it produces and driven from `tidemark.analysis.pipeline`. The run order therefore comes out of the functions rather than out of a written order. The driver reads a step's result back from its cache under `.cache/hamilton/` wherever an earlier run computed it under the same key, the key `StepCache` in `tidemark.analysis.pipeline.keys` builds from the step's code, the fingerprint of each result it reads, and the settings, as **[Each Step's Key](https://tidemark.fyi/methods/graph#each-step-s-key)** sets out. A step reading a directory under `data/` reads it through the `Snapshot` a step computed on every run takes of it, so the key covers the files the step reads. A recorded run writes each table derived from another table into its own directory under `data/runs/` as Parquet, through the savers `Graph.saved` names, each handing the table to `Legible` in `tidemark.analysis.pipeline.runs`, which writes every column but one of floats or of integers no wider than 64 bits as text, and the run's record names each saved table holding a row, so Hamilton's viewer reads every table the record names. The seam sits at the fetch, in that a fetched file's cache is `data/` itself, so the graph begins at the first step that reads a fetched file. Every analytic choice is a field of `PipelineConfig` in `tidemark.analysis.pipeline.config`, a [Pydantic](https://docs.pydantic.dev/) model with `extra="forbid"` that steps take as `config`, so a threshold is one named field with a docstring rather than a literal. Hamilton imports every extension it finds installed the first time a module imports its decorators, the pandas one among them, which adds about a third of a second to the start of a command that loads the analysis steps. `start` in `tidemark.tooling.startup.imports` sets `HAMILTON_AUTOLOAD_EXTENSIONS` to `0` in every interpreter of the environment, which turns that off, and `tidemark.analysis.pipeline.graph` loads the polars extension its checks use itself. It also registers the Parquet reader and writer `tidemark.analysis.pipeline.adapters` holds under the name `polars_parquet`, which a step keeping a polars frame names through `@cache(format="polars_parquet")` or `save_to.polars_parquet`. The extension's own reader passes `read_parquet` arguments polars 2.0 removed, and Hamilton's cache reads through the first reader registered under a name, so the pair takes a name of its own.

| **Layer** | **Form** | **Why** |
|---|---|---|
| The station catalog | A Parquet table the package ships, rebuilt by `mise run data:catalog`, which records the service answers it read, and rebuilt again from those answers by the same task under `-- --check` | *One format across every table the project writes, with each column carrying its own type so a station id keeps its leading digits* |
| The pass schedule | A Parquet table the package ships for each table the pass schedule computes, rebuilt from the fetched passes by `mise run data:schedule` and checked for drift by the same task under `-- --check` | *The site draws the schedule from a clone that has fetched no pass, so the tables it reads travel with the package as the station catalog does* |
| The example passes | A JSON file the repository tracks under `docs/.vitepress/lib/rendered/` for the Level 2 pass the heights page draws at each gauge, the one whose height stands nearest the median of the gauge's passes, drawn from the samples table by `mise run docs:render` and kept as it stands where the store holds no sample | *The site draws each pass from a clone that has fetched none, as it draws the schedule* |
| Fetched SWOT passes | One NetCDF per pass, holding the variables the samples table and the pass schedule read on the lines and the pixels within reach of a gauge as [PO.DAAC](https://podaac.jpl.nasa.gov/)'s OPeNDAP service writes them, or cut from the whole pass PO.DAAC's archive serves where the service does not serve the pass, beside the samples table, one Parquet file per part in `data/swot/samples/` holding its samples within reach of a gauge, and `data/swot/digests.json`, the SHA-256 of each part a share under `--only parts` last hashed, which a share under `--only tables` reads in place of the parts | *The values exactly as NASA stored them, with every attribute and flag meaning intact* |
| Fetched gauge series | Parquet per station, one file per range of its series | *The services stream CSV and JSON, so Parquet is the first binary form* |
| Every derived table | Held as a polars frame each later step reads, with a copy written into the run's own directory under `data/runs/` as Parquet by every recorded run, every column but one of floats or of integers no wider than 64 bits as text | *Every later step filters a frame by station rather than slicing a grid, and Hamilton's viewer reads each copy holding a row* |

Each fetched directory carries a `manifest.json` naming the request that produced it, so a changed request, such as another reach around the gauges or another set of columns a gauge publishes, regenerates the directory rather than mixing two requests. Beside it, a gauge's directory and a SWOT file's carry a `revisions.json` once a fetch replaces a range or a pass its source revised, as `release.md` → Revisions Between Releases sets out.

`Graph.shape` describes the declared steps, the steps each one reads, and what each one returns, which `docs:render` writes to `docs/.vitepress/lib/rendered/graph.json` for the site to draw on the methods page. The drawing therefore follows the functions the same way the run order does, so a step added to a steps module reaches the page and a step removed leaves it, and `repo:audit` fails the row where the file has drifted from the package.

## Data Access

| **Source** | **Arrives Through** | **Credential** | **Lands Under** |
|---|---|---|---|
| SWOT granules | `earthaccess`, with `mise run data:login:earthdata` checking a typed credential against Earthdata and then writing the `urs.earthdata.nasa.gov` entry itself at the path `earthaccess.auth.netrc_path()` returns, so later fetches skip the prompt | *A free NASA Earthdata account, read from `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair, or `~/.netrc` in that order, never entering the repository, the `[env]` block, or a task file* | `data/` through a fetch task |
| SWOT Level 3 files | AVISO's THREDDS server through the fetch's own HTTPS session, with `pydap` decoding each DAP2 answer, an answer carrying data in the attempt that requests it, so one cut short is sent again as a refused request is, with `mise run data:login:aviso` checking a typed credential against the server and writing the `tds-odatis.aviso.altimetry.fr` entry of `~/.netrc`, which `requests` reads on every request | *A free AVISO+ account, optional, since only a Level 3 pass the newest release lacks needs it, never entering the repository* | `data/` through a fetch task seeded from the newest release, never committed, under the AVISO License as `swot-data.md` → The AVISO License sets out |
| The gauge series | The NERACOOS ERDDAP through `erddapy` for every gauge but the NOAA stations, or the stakeholder's files placed by hand at the path the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page names | *None, or the stakeholder's handoff* | `data/`, never committed, with that page saying how to obtain a provided file and where to place it |
| The NOAA station metadata | The CO-OPS metadata API, read by `mise run data:catalog` into the station catalog with the heights of each station's datums above its station datum | *None* | `src/tidemark/sources/gauges/` |
| A release's data | `gh release list`, `gh release view`, and `gh release download`, which the fetch tasks run on the newest release the repository has published that carries each tar, or on the one `--release` names, checking each against the SHA-256 digest GitHub lists for it | *A `gh` login that reads the private repository, or `GH_TOKEN`, and without one the fetch prints why and seeds nothing* | `data/`, through a staging directory beneath it, and `.cache/releases/`, which keeps each download under its SHA-256 |
| The NOAA stations' series | The CO-OPS Data API on the station datum, a month at a time, every month of every station at once, each refused request sent again once its host reopens, at the pace that host's refusals set, over the months the CO-OPS data inventory lists, through `mise run data:fetch:gauges` | *None* | `data/gauges/` |
| The USGS gauges' series | The USGS Water Data API through the fetch's own session, every request to the API alone carrying the key `API_USGS_PAT` holds or `mise run data:login:usgs` saved in its `X-Api-Key` header, through `mise run data:fetch:gauges` | *None, or a free API key, optional, which raises the API's hourly limit on requests and never enters the repository* | `data/gauges/` |
| The OpenStreetMap coastline | osmdata's daily coastline split into lines in WGS 84, seeded from the newest release carrying it or downloaded and cut to the box around every gauge by `mise run data:fetch:coast`, which keeps the cut it holds and records the day of the OpenStreetMap data until `-- --refresh` replaces it | *None* | `data/coast/` |
| The GEOID18 grid | PROJ's CDN, which serves NGS's model as the GeoTIFF PROJ reads, seeded from the newest release carrying it or downloaded by `mise run data:fetch:geoid` and checked against the SHA-256 digest PROJ's catalog records | *None* | `data/geoid/` |
| The GNSS station velocities | The Nevada Geodetic Laboratory's MIDAS table in the IGS20 frame, seeded from the newest release carrying it or downloaded by `mise run data:fetch:gnss`, which keeps the table it holds and records the day NGL wrote it until `-- --refresh` replaces it | *None* | `data/gnss/` |
| The tides each gauge's head reads | The EC2015 tidal database Szpilka and colleagues computed, downloaded once from the Dropbox link the ADCIRC tidal databases page gives, checked against the SHA-256 digest it first gave, and cut to the box around every gauge's reach, beside NOAA's six-minute predicted tide on MSL from the CO-OPS Data API at each harmonic station a head read from NOAA reads, each year from 2022, and beside the hourly water level GoMOFS nowcasts on either side of each look the shipped pass schedule lists as held at a gauge a head read from GoMOFS reads, cut from NCEI's THREDDS server with `pydap` decoding each DAP2 answer to the box around the gauge's reach, all through `mise run data:fetch:tides`, which keeps what it holds until `-- --refresh` downloads the database again | *None* | `data/gauges/` |

A sample cleansed of anything the stakeholder has not cleared may be committed under `tests/py/<group>/<subpackage>/fixtures/` where a test needs a real shape to read, kept small enough that a reviewer can read it, per `testing.md`.

### The Data a Commit Pins

A clone takes its code from git and its data from the release whose tag it checks out, and the record tying the two is the tracked `packs.json` beside `parts.json` in `src/tidemark/sources/swot/manifests/`, which pins each file a release carries by its SHA-256 and its size. `tidemark update`, which `mise run data:update` runs, is the check that the data and the tables a commit holds match what the sources serve, because it runs every fetch, rebuilds each shipped table that differs from the store, and packs and pins again each tar whose files changed. A release therefore follows an update run on the commit it publishes, and `mise run gha:roll` publishes the draft at that commit, uploading the files its `packs.json` pins and fetching nothing, as `release.md` → Release Day sets out. The `🤿 Suite` row fails where a commit's `parts.json` hashes otherwise than the digest its `packs.json` records, so a table rebuilt without a pack fails the pull request carrying it.

## The README

The README carries the opening a reader needs and the places on the site to start from, and the site under `docs/` does the explaining, so a fact a page states in full reaches the README as a link to that page rather than as a second copy. It opens on the identity's logo, set in the title `docs/assets/identity/title.svg` draws, and then one row of linked badges, each pairing a glyph under `docs/assets/badges/` with a shields.io pill in Toronto, as `visual-identity.md` → Logo sets out, because the first screen a reader meets on GitHub is then the project's own mark and its live figures. Its sections land in this order:

1. **About**, a statement of what the project tests in the stakeholder's own vocabulary, which gauges it compares against which standard, and one sentence on what the site explains
2. **Where to Start**, three panes on one waterline for understanding, checking, and running the project, then one bullet per place to start, each a bold link to the page beside what it holds, ending on a link to `.github/CONTRIBUTING.md` for the workflow
3. **Attribution**, citing every data source, the stakeholder, and the instructor, with the row of seals under `docs/assets/seals/` linking the Credits on the Data overview

The README carries the one line running the setup script and no other install step, since **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** gives the commands a reader pastes and **[The Tasks](https://tidemark.fyi/reproduce/tasks)** names each task. A link from the README into the site takes the deployed address (*`https://tidemark.fyi/reproduce/clone`*), because GitHub shows a relative link to a page's Markdown as that file's source rather than as the page. No row checks such a link, since `site:linkcheck` runs with no network, so renaming a page takes a search of the README for its old address.

## Never in the Repository

| **Never Committed** | **Why** | **Mechanism** |
|---|---|---|
| A notebook | The class rules `.ipynb` files out for projects | *Prototyping happens in a scratch file under a `mktemp -d` directory, and the answer lands as a function* |
| Data | GitHub warns at 50 MB and blocks a file over 100 MB, a stakeholder's series must never sit in history, and the AVISO License forbids sharing an original, unmodified Level 3 file through a platform meant for onward mass distribution | *`data/` is gitignored past its `.gitkeep` and filled by tasks and by the record `tidemark run` keeps* |
| A credential | Every login and key belongs to the reader | *The file `earthaccess.auth.netrc_path()` names, or an environment variable the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page names, with `.dodsrc` and `.urs_cookies` gitignored because `earthaccess` writes both under the home directory and copies the first into the working directory on Windows* |
| Build output and caches | A rerun regenerates them | *`.venv/` and `.cache/` are gitignored from the first commit* |
| A paper's PDF | The DOI its entry in `src/tidemark/site/citations/tables/references.bib` carries resolves to the publisher's page, and a paywalled paper's license bars redistributing it | *The parent-level `docs/papers/`, outside every clone, so no ignore rule is needed* |

A large file committed by accident is removed from history rather than merely deleted, which is the expensive lesson the class warns about.

## The Six-Month Rule

The `🪼 Clone` job of `🌊 CI` proves that the repository reproduces from nothing on every pull request `🌊 CI` runs on, and such a pull request is ready only once that job passes on its head commit. A pull request touching only the site's pages starts no `🌊 CI` run, since its path filter leaves those pages to `🌊 Site`, and no change to them alters whether the clone installs. The job keeps no tool or package cache, so every tool, every wheel, and `.venv` arrive the way they arrive on a reader's machine:

1. It prints the runner's `/etc/os-release`, so each run records the system it proved the install on, and fails where a `mise` is already on the path or at `~/.local/bin/mise`, so a broken install never passes on a `mise` the runner carried
2. It links the checkout at `~/tidemark`, where the setup script `docs/public/start` keeps a clone already in place, and runs the checkout's copy of that script under the workflow token in place of a login, with `TIDEMARK_SITE` naming the checkout's own `docs/public` so the script downloads the installer and the bootstrap configuration the branch carries rather than the deployed ones, which installs `mise` through that installer and then runs `mise bootstrap`, whose task runs `mise trust` and the `setup` task on the clone, as **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone#the-setup-script)** sets out
3. It runs `mise test` on the clone through the `mise` the script installed, in the same step, so the job fails where the script or the suite fails

The job reaches no credential but the workflow token, so it fetches no data. A data task or subcommand a change adds therefore runs once locally before the push, in the worktree, and where it writes a figure under `docs/pages/figures/`, the regenerated figure is diffed against the committed one. A figure that differs only in typeface passes, whereas one that differs in data or layout, a fetch that fails, or an import that fails is a finding to fix on the branch before the push.

`mise doctor project` serves a different purpose, in that it reports whether the machine in front of a teammate meets the requirements a clone carries, one check per requirement declared under `[doctor.checks]` in `.mise/config.toml`. It stays out of the job on purpose, because the Earthdata check finds no credential on the runner and would fail every pull request. Run it separately when the question is what a machine lacks rather than whether the repository reproduces.

The site suite holds each drawing under `docs/pages/figures/` against the one `mise draw` writes, so a drawing that differs fails `mise verify` locally and the site's suite on a pull request.
