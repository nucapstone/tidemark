# Reproducibility and Repository Shape

The repository is graded on whether a peer can reproduce its results from the command line, end to end, six months from now, and the same bar is what makes it worth handing to the stakeholder after the semester. This file holds what the repository carries, how a dependency and a data file arrive, where every cache lives, what a session's commands may write and reach, what the task tree promises, and how the promise is proven from a fresh clone.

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
├── .mise/              Tool pins, the cache environment, the doctor checks, and the
│                       hooks:hook and drafts:lint tasks in config.toml, the lockfile,
│                       the tidemark script under bin/ with its prose and pytest copies,
│                       and the task tree under tasks/, which holds workspace/link
├── .gitignore          The venv, .cache/, and everything under data/
├── CITATION.cff        The citation, its version, authors, and license
├── LICENSE.md          The MIT License text
├── pyproject.toml      The manifest, the dev group, and the tool tables
├── uv.lock             The locked resolution a reader's uv sync installs
├── data/               Fetched and stakeholder-provided inputs and the record of each
│                       run, gitignored past its .gitkeep
├── docs/               The site, meaning the pages under pages/ with the committed
│                       drawings under pages/figures/, the annotated bibliography, the
│                       badge and logo assets, and the site's own tooling
├── src/tidemark/       The namespace package, one subpackage per subject as each lands
└── tests/              The suite, its conftest files and common/ helpers, and its fixtures/
```

The repository root holds only the files a tool requires there, meaning the manifest and its lockfile, git's `.gitattributes` and `.gitignore`, the citation, and the license, because every other file at the root is one a reader passes before reaching the code. The README and the templates sit under `.github/`, the version pins in `.mise/config.toml`, and each tool's configuration in the folder holding the code it governs, split per folder where that code spans several, so the site's `tsconfig.json`, `vitest.config.ts`, `knip.ts`, and `.oxlintrc.json` sit under `docs/.vitepress/` and the Python tools read their `[tool.*]` tables in the manifest.

The package layout beneath `src/tidemark/` lives at `python-style.md` → Package Layout, and the suite's shape at `testing.md`.

## The Manifest

`pyproject.toml` is the one manifest, and `uv.lock` beside it is what a reader's `uv sync` installs.

| **Table** | **Holds** |
|---|---|
| `[project]` | The name, the version the weekly release bumps, `readme` naming `.github/README.md`, `requires-python`, the runtime dependencies, and the keywords `gha:sync:rulesets` sends as the repository's topics |
| `[project.scripts]` | `tidemark`, pointing at the cyclopts `App` in `tidemark.cli` |
| `[project.urls]` | `Documentation`, `Homepage`, and `Repository`, the labels the [well-known project URLs](https://packaging.python.org/en/latest/specifications/well-known-project-urls/) specification normalizes |
| `[dependency-groups].dev` | The formatter, the test tools, `minijinja` for the summary templates the audit's `TemplateCheck` reads, `coverage` for the pooled total the `🌊 Pages` workflow publishes and for the path of the HTML report's stylesheet, which `tidemark.docs.inventory` reads out of `[tool.coverage.html]`, `tree-sitter` beside `tree-sitter-bash` for the grammar the hooks read a command through, and `apache-hamilton[experiments]` for the viewer `data:browse` opens, every one of which a task or a workflow runs through `uv run` |
| `[tool.coverage.html]` | The directory under `.cache/coverage/` the HTML report takes, the stylesheet `docs:render` writes from the palette, and a title naming the commit `COMMIT` carries |
| `[tool.coverage.json]` | The JSON summary beside the HTML report, which `repo:tally` pools with the site's |
| `[tool.coverage.report]` | `fail_under = 95`, the project gate `py:cover` enforces, `include_namespace_packages` so a module no test imports counts against it, `precision = 2` so the gate compares the total to two decimals, and `show_missing` so a local run names the uncovered lines |
| `[tool.coverage.run]` | Branch coverage over `.claude/drafts`, `.claude/hooks`, and `src/tidemark`, with the data file under `.cache/coverage/` |
| `[tool.hatch.build.targets.sdist]` | `only-include` naming the tracked top-level paths, so the archive carries the package, the tests, the hooks the tests import, the tasks, and the workflows without the caches or `data/` from any working tree. Hatchling adds the readme, the license, `pyproject.toml`, and `.gitignore` on its own |
| `[tool.hatch.build.targets.wheel]` | The package path, so the editable install finds a namespace package, and `dev-mode-dirs` naming `.mise/tasks/gha` beside `src`, so the editable install also puts `task_io.py`, the module holding the input and output the GitHub tasks share, on the environment's path for the tests, for every task that does not sit beside it, and for the audit's `TemplateCheck`, which is why `tidemark.repo.workflows` imports only inside a checkout |
| `[tool.prose]` and `[tool.prose.imports]` | The formatter's target version and the first-party package name |
| `[tool.pytest]` | The strict options, the registered marks, the cache path, the workers the suite runs on, and `pythonpath` naming `.claude` so `hooks` imports without an install, per `testing.md` |

A dependency lands as follows:

1. Edit the array directly, adding the bare unpinned name in its alphabetical position, because `uv add` writes a lower-bound specifier onto the entry and appends out of order, and `uv.lock` carries the resolved version
2. Run `mise relock` to reconcile `uv.lock` and `.mise/mise.lock` in one command
3. Run `mise x -- uv sync` when the environment does not yet carry the new dependency
4. Commit the manifest and the lockfile together, because the `🪝 Lockfile` row of `🌊 CI` fails a pull request whose manifest and lockfile disagree

The manifest carries no second formatter or linter, because `prose format` is the house style and `mise lint` gates on it, per `python-style.md` → Running the Formatter.

## The Task Tree

The task tree under `.mise/tasks/` is the reproducibility contract, in that every command a reader runs to rebuild a result is a task mise discovers, listed by `mise tasks` and described by its own frontmatter. `mise verify` runs every check a pull request runs, and those rows are the same tasks run one per row, per `ci.md`.

`CLAUDE.md` → Tooling tables every task beside its alias and what it runs, and the site's **[The Task Reference](https://tidemark.fyi/reference/tasks)**, which `docs:render` writes into `docs/pages/reference/tasks.md` from each task's own frontmatter, carries the same list for a reader.

- Every operation runs through its task, passing any further arguments after the task name (*`mise test -- -m network`, `mise format -- --diff`*), because the `[env]` block in `.mise/config.toml` routes every cache under `.cache/` and sets `UV_LOCKED` only under mise. A command with no task behind it runs as `mise x -- <command>`, whereas a bare `uv run pytest` writes `__pycache__/` beside the source and rewrites a `uv.lock` that lags the manifest rather than refusing it
- An operation run by hand more than once becomes a task, or an argument an existing task forwards, in the change that needed it. The tasks built first are the ones that shorten the local loop and the ones a workflow or a remote machine calls, since a CI row and a laptop then run the same command
- A data fetch is a task under `.mise/tasks/data/` rather than a function's side effect, and from then on a function reads a file that task already produced
- The site's tools install only from `docs/bun.lock`, in that `site:install` passes `--frozen-lockfile` and then runs `bun prune`, which removes a package the lockfile no longer names the way `--exact` does for a `uv run`, and every site task runs its tool from `docs/node_modules/.bin`, so a tool the lockfile lacks stops the task. No task runs `bunx`, because `bunx` downloads the newest release of a missing tool, and `bunx --no-install`, measured on bun 1.4.2, still runs the copy an earlier download left in bun's temporary directory. `repo:audit` fails a task that runs `bunx` or installs without the flag. `docs/bunfig.toml` sets `ignoreScripts`, so no install runs a package's install script, a `bun add` typed by hand included, where the `--ignore-scripts` flag on `site:install` covers that task alone
- A fetch task declares no `sources` or `outputs` and leaves its command to fetch what it lacks under an unchanged request, since a gauge holding its whole series asks only for the days whose tally on the ERDDAP differs from its own and each pass counts as current on its own. The subcommand the task runs calls `Store.prepare` in `tidemark.storage.store` on the directory it fills before writing, so a changed request empties that directory rather than mixing two requests' files in it. The request it passes is a subclass of `Request` in the same module, whose docstring sets out what a field may hold, and `prepare` raises `TypeError` on a value that is neither a JSON type nor a date before it removes anything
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
| Node's compiled modules | `.cache/node/` | `NODE_COMPILE_CACHE` in the mise `[env]` block |
| matplotlib's font list | `.cache/matplotlib/` | `MPLCONFIGDIR` in the mise `[env]` block |
| Hamilton | `.cache/hamilton/` | The driver's `with_cache` path in `tidemark.pipeline` |
| The advisory ledger | `.cache/ledger/` | `HOOKS_STATE_DIR` in the mise `[env]` block |
| Bun's packages | `.cache/bun/` | `[install.cache].dir` in `docs/bunfig.toml` |
| VitePress | `.cache/vitepress/` | `cacheDir` in `docs/.vitepress/config.ts` |
| Vitest | `.cache/vitest/` | `cacheDir` in `docs/.vitepress/vitest.config.ts` |
| tsc's build info | `.cache/tsc/` | `--tsBuildInfoFile` in `.mise/tasks/site/typecheck` |
| zizmor's responses from GitHub's API | `.cache/zizmor/` | `--cache-dir` in `.mise/tasks/gha/lint` |
| The Python suite's coverage reports | `.cache/coverage/py/` | `[tool.coverage.html].directory` and `[tool.coverage.json].output` |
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

## The Sandbox

Every command a session runs through the Bash tool runs inside Claude Code's [sandbox](https://code.claude.com/docs/en/sandboxing), which the operating system enforces on the command and on every process it starts, through Seatbelt on macOS and bubblewrap on Linux and WSL 2. The sandbox is the boundary and the Bash hook is the guard on phrasing, in that the hook reads a command's text the way a permission rule does, whereas the sandbox holds whatever the command runs to the paths and hosts below. A write or a connection the sandbox refuses is therefore the sandbox working rather than a defect to route around, so the session names the path or the host to the user instead of trying the command in another form. The one exception is a GitHub call the sandbox kept inside because its call held something besides it, such as a `cd`, a pipe, or another command, which runs again as a call of its own, per Commands Outside the Sandbox below. Claude Code runs every hook outside the sandbox, so the sweep clears scratch whatever the sandbox allows.

The `sandbox` block in `.claude/settings.json` sets the boundary through the keys the [settings reference](https://code.claude.com/docs/en/settings-reference#sandbox-settings) documents:

| **Key** | **Value** | **What It Does** |
|---|---|---|
| `enabled` | `true` | *Runs every Bash command inside the sandbox* |
| `allowUnsandboxedCommands` | `false` | *Ignores a retry outside the sandbox, so a command the sandbox refuses stays refused unless `excludedCommands` names it* |
| `failIfUnavailable` | `true` | *Stops Claude Code at startup on a machine where the sandbox cannot start, such as a Linux or WSL 2 machine without the `bubblewrap` and `socat` packages the sandboxing page's [Linux setup](https://code.claude.com/docs/en/sandboxing#set-up-linux-and-wsl2) installs, which the `sandbox` check in `mise doctor project` looks for* |
| `enableWeakerNetworkIsolation` | `true` | *Lets a command on macOS reach the system's TLS trust service, `com.apple.trustd.agent`, which mise, lychee, and zizmor each verify a certificate through, since each links Apple's Security framework, so a `mise install` or a `mise lock` on an empty cache, `mise linkcheck --online`, and zizmor's online audits fail without it, where the [settings reference](https://code.claude.com/docs/en/settings-reference#sandbox-enableweakernetworkisolation) says it "reduces security by opening a potential data exfiltration path through the trust service"* |
| `filesystem.allowWrite` | *The paths below* | *Lets a command write them beside the paths the sandbox already allows* |
| `network.allowedDomains` | *The hosts below* | *Lets a command reach them through the proxy the sandbox routes every connection through* |
| `excludedCommands` | *The commands below* | *Runs each outside the sandbox, through the permission flow rather than around it* |

### A Teammate's Own Settings

Claude Code combines each list in this block with the same list in a teammate's `.claude/settings.local.json`, which `.gitignore` keeps out of git, and in their `~/.claude/settings.json`, so an entry there adds a path, a host, or an excluded command beside the repository's, per the settings page's [Lists Merge Instead of Overriding](https://code.claude.com/docs/en/settings#lists-merge-instead-of-overriding). A switch set in `.claude/settings.local.json` overrides the repository's, whereas one set in `~/.claude/settings.json` gives way to it, except a `false` for `allowUnsandboxedCommands`, which holds from either file. The same `false` passed through `--settings` or set in managed settings makes the sandbox admin-required, and Claude Code then ignores every `excludedCommands`, `allowedDomains`, and `allowWrite` entry in the repository's file along with its `true` for `enableWeakerNetworkIsolation`, so each `gh` call, fetch, push, and write above the worktree fails until the teammate's own `~/.claude/settings.json` carries the entries the session needs, per the sandboxing page's [Repository Settings Under an Admin-Required Sandbox](https://code.claude.com/docs/en/sandboxing#repository-settings-under-an-admin-required-sandbox).

The `claude` check in `mise doctor project` holds Claude Code to 2.1.290 or later, the release that brought the last change this section rests on, per the [changelog](https://code.claude.com/docs/en/changelog). From 2.1.277 every command in a call has to match an excluded pattern, from 2.1.285 a teammate's own settings meet the repository's as above, and from 2.1.290 Claude Code asks before an edit to the file a linked settings file points at, which is how the `.claude/settings.json` above the worktrees reaches a worktree.

### Paths a Command Writes

Inside the sandbox a command writes the working directory, the per-user temp directory Claude Code points `TMPDIR` at, and, from a session started in a worktree, the bare clone's shared git directory apart from its `config` and `hooks`. `filesystem.allowWrite` adds the paths the fresh clone `/deliver` proves, `mise verify`, and the data tasks write outside those, whereas every cache the repository's own tools write lands under `.cache/`, per Caches above:

| **Path** | **Written By** |
|---|---|
| `/tmp` and `/private/tmp` | *The scratch every experiment starts in, under the name Linux gives it and the name macOS resolves `/tmp` to, since a Seatbelt rule matches the resolved path* |
| `~/.cache/uv` | *uv's cache, which `uv sync` fills and writes again each time it builds the project itself* |
| `~/.local/share/mise` and `~/.local/state/mise` | *mise's installed tools beside the shims `mise install` rewrites, and the configs `mise trust` records* |
| `~/Library/Caches/mise` and `~/.cache/mise` | *mise's cache, on macOS and on Linux* |
| `~/Documents/Projects/tidemark/docs/unfiled` and `~/Documents/Projects/tidemark/worktrees` | *The unfiled specs `/file` moves and the worktrees `/cleanup` removes, which sit above a session started in a worktree* |

### Hosts a Command Reaches

A command reaches the network only through the sandbox's proxy, which passes each host `network.allowedDomains` lists:

| **Host** | **Reached By** |
|---|---|
| `github.com`, `release-assets.githubusercontent.com`, `nodejs.org`, and `unofficial-builds.nodejs.org` | *`mise install`, downloading each tool `.mise/mise.lock` records, with node on a musl Linux coming from `unofficial-builds.nodejs.org`, and git over HTTPS* |
| `api.github.com` | *zizmor's online audits under `gha:lint` wherever a token is set, and `gh` in a call the sandbox keeps, where `gh` reads its token from a file rather than the keychain* |
| `mise-versions.jdx.dev` | *`mise install`, reading the release data of the tools it installs* |
| `pypi.org` and `files.pythonhosted.org` | *`uv sync`* |
| `api.osv.dev` | *`uv audit` in `lock:check`* |
| `registry.npmjs.org` | *`bun install` in `site:install`, and `bun audit` in `lock:check`* |
| `data.neracoos.org` | *`data:fetch:gauges` and `data:catalog`* |
| `api.tidesandcurrents.noaa.gov` and `dashboard.hohonu.io` | *`data:catalog`* |
| `cmr.earthdata.nasa.gov`, `urs.earthdata.nasa.gov`, and `opendap.earthdata.nasa.gov` | *`data:fetch:swot`, listing the passes, logging in, and requesting each pass's lines* |
| `archive.swot.podaac.earthdata.nasa.gov` and `d176wrl3f7yqfo.cloudfront.net` | *`data:fetch:swot`, downloading whole each pass the OPeNDAP service does not serve, from the CloudFront address the archive redirects the download to* |
| `api.waterdata.usgs.gov` | *The USGS Water Data API, which serves each USGS gauge's water levels* |
| `tds-odatis.aviso.altimetry.fr` | *AVISO+'s THREDDS server, which serves the SWOT Level 3 product `swot-data.md` describes* |
| `doi.org` and `api.crossref.org` | *The request for a study's BibTeX that `.github/CONTRIBUTING.md` → Citing a Study sends to `doi.org`, which redirects it to Crossref's API* |

Each check `mise doctor project` runs against a service reaches one of these hosts, and `tests/hooks/settings.py` holds the list to every host those checks, earthaccess's search and login, and the downloads in `.mise/mise.lock` and `uv.lock` name. A host the list leaves out prompts in Manual and `acceptEdits` mode, passes in `bypassPermissions` mode, and is refused in `dontAsk` mode, whereas under auto mode it is reached only where the command names it for the classifier to review, per the sandboxing page's [Hosts Outside Your Allowed Domains](https://code.claude.com/docs/en/sandboxing#hosts-outside-your-allowed-domains). `mise linkcheck --online` reaches every address the site links to, which no list keeps current, so it runs at the `!` prompt, where Claude Code runs a command outside the sandbox even with the retry turned off, per the sandboxing page's [Turn Off the Retry With Strict Sandbox Mode](https://code.claude.com/docs/en/sandboxing#turn-off-the-retry-with-strict-sandbox-mode).

### Commands Outside the Sandbox

`excludedCommands` runs each command below outside the sandbox, where it needs a credential, a port, or a path that no setting opens inside it:

| **Command** | **Why It Runs Outside** |
|---|---|
| `gh`, `git fetch`, `git pull`, `git push`, and `git ls-remote` | *Each reaches GitHub with the credential `gh` and git keep, which macOS holds in the keychain, a store no sandbox setting opens* |
| `mise bump`, `mise lift`, and their full names, `mise run repo:bump` and `mise run lock:lift`, beside `mise run gha:sync:labels` and `mise run gha:sync:rulesets` | *Each calls `gh` inside its task, which `gh *` never reaches, since a pattern matches the text of a call rather than the programs a task runs* |
| `mise run gha:save` | *It runs one `gh` read and writes what it prints to the file named first, since `gh` takes no flag naming an output file and a redirection keeps the call inside the sandbox* |
| `mise serve`, `mise run site:serve`, `mise run data:browse`, and the `mise x -- uv run --locked python -m http.server` line `.claude/agents/graybeard.md` serves a built site through | *Each listens on a local port, which the sandbox refuses to bind on macOS and keeps private to the command on Linux and WSL 2, so a browser on the same machine never reaches it* |
| `mise run data:login` | *It writes the login to `~/.netrc` and creates `~/.urs_cookies` and `~/.dodsrc`, three files in the home directory `allowWrite` leaves out, and where no variable carries a login it prompts, which a teammate answers by running it at the `!` prompt* |
| `mise format` | *It rewrites the hook package under `.claude/hooks/`, a [protected path](https://code.claude.com/docs/en/sandboxing#protected-paths) the sandbox denies a write to whatever `allowWrite` says* |
| `mise run workspace:link` | *It repoints the links in the `.claude` above the worktrees, which the sandbox protects in every directory above the working one* |
| `git -C ~/Documents/Projects/tidemark/.bare branch -D` | *It rewrites the bare clone's `config`, which the sandbox denies from a linked worktree, so a delete inside the sandbox removes the branch and leaves its section in `config` behind* |
| `git merge` and `git checkout` | *Replacing a file under a protected path such as `.claude/skills/` fails inside the sandbox with `unable to unlink old`* |

- A pattern matches the text of each command in a call, as written, and a call runs outside only where a pattern covers every command in it, so `git -C <directory> push`, `mise -C <directory> format`, a `gh` call behind `GH_REPO=nucapstone/tidemark`, and a `gh` call piped into `grep` or `base64` all stay inside
- Claude Code keeps a call inside whatever the patterns say where it holds a `cd`, `pushd`, or `popd`, a command substitution or a subshell, a control-flow block such as `if` or `for`, or a redirection other than one that only duplicates a file descriptor, as `2>&1` does, per the [`excludedCommands` reference](https://code.claude.com/docs/en/settings-reference#sandbox-excludedcommands)
- A recipe therefore runs an excluded command as a call of its own, with any `cd` as a call before it, passes `--repo` to `gh` rather than setting `GH_REPO`, filters what `gh` prints through `--jq` rather than a pipe, and saves a read to a file through `mise run gha:save` rather than a redirection
- A `cd` carries over to the next call in the main session alone, and only into a directory inside the one the session started in or a working directory added to it, so a subagent runs an excluded command from the directory its session started in, and a recipe that needs another directory, such as the bare clone, runs in the main session
- A GitHub call the sandbox kept inside fails on macOS, `git` with `could not read Username` and `gh` with a `401`, and it runs again as a call of its own, the one refusal a session answers by retrying
- `hooks.bash` returns the `sandboxed` advisory whenever it reads an excluded command in a call that stays inside, naming these forms, and never denies the call
- `git worktree add` with a path that is absolute, starts with `~`, or holds a `..` segment stays inside the sandbox whatever the list says, so `.claude/docs/git-workflow.md` → Creating an Issue Worktree runs from a session started at the parent level, where the bare clone sits inside the working directory, whereas from a session started in a worktree the new worktree lands without its upstream
- A file under a protected path that no command can write inside the sandbox is edited through the Edit or Write tool, which runs outside the sandbox and passes through the permission flow

### Process Pools on macOS

`ProcessPoolExecutor` checks the system's semaphore limit as it is constructed through `os.sysconf("SC_SEM_NSEMS_MAX")`, a read the sandbox's Seatbelt profile refuses on macOS with `PermissionError`, which the check lets through. `data:fetch:swot` and the tracks step in `tidemark.swot.steps` therefore open their pools through `processes` in `tidemark.swot.processes`, which reads that refusal as a limit that cannot be known, the change [python/cpython#155912](https://github.com/python/cpython/issues/155912) proposes for the check itself.

## The Pipeline DAG

Every analysis step after the fetch is an [Apache Hamilton](https://hamilton.apache.org/) node, meaning a function whose parameters name its inputs, declared in the subpackage of what it produces and driven from `tidemark.pipeline`. The run order therefore comes out of the functions rather than out of a written order, . The driver computes every step again on every run, since the fingerprint its cache under `.cache/hamilton/` files a result by covers the step's own source and inputs and misses a file the graph did not write and the code a step calls. A recorded run writes each table derived from another table into its own directory under `data/runs/` as Parquet, through the savers `Graph.saved` names. The seam sits at the fetch, in that a fetched file's cache is `data/` itself, so the graph begins at the first step that reads a fetched file. Every analytic choice is a field of `PipelineConfig` in `tidemark.pipeline.config`, a [Pydantic](https://docs.pydantic.dev/) model with `extra="forbid"` that steps take as `config`, so a threshold is one named field with a docstring rather than a literal. Hamilton imports every extension it finds installed the first time a module imports its decorators, the matplotlib and pandas ones among them, which adds seconds to the start of every `tidemark` command. `HAMILTON_AUTOLOAD_EXTENSIONS = "0"` in the mise `[env]` block turns that off, and `tidemark.pipeline.graph` loads the polars extension its checks and savers use itself, so it is loaded whether or not a command runs under mise.

| **Layer** | **Form** | **Why** |
|---|---|---|
| The station catalog | A Parquet table the package ships, rebuilt by `mise run data:catalog` and checked for drift by the same task under `-- --check` | *One format across every table the project writes, with each column carrying its own type so a station id keeps its leading digits* |
| The pass schedule | A Parquet table the package ships for each table the pass schedule computes, rebuilt from the fetched passes by `mise run data:schedule` and checked for drift by the same task under `-- --check` | *The site draws the schedule from a clone that has fetched no pass, so the tables it reads travel with the package as the station catalog does* |
| Fetched SWOT passes | One NetCDF per pass, holding every variable on the run of lines crossing the box around every gauge's reach as [PO.DAAC](https://podaac.jpl.nasa.gov/)'s OPeNDAP service writes them, or cut from the whole pass PO.DAAC's archive serves where the service does not serve the pass, beside the Parquet table of their samples within reach of a gauge that the fetch writes | *The values exactly as NASA stored them, with every attribute and flag meaning intact* |
| Fetched gauge series | Parquet per station, one file per range of its series | *The services stream CSV and JSON, so Parquet is the first binary form* |
| Every derived table | Parquet, written into the run's own directory under `data/runs/` by every recorded run | *Every later step filters a frame by station rather than slicing a grid* |

Each fetched directory carries a `manifest.json` naming the request that produced it, so a changed request, such as another reach around the gauges or another set of columns a gauge publishes, regenerates the directory rather than mixing two requests.

`Graph.shape` describes the declared steps, the steps each one reads, and what each one returns, which `docs:render` writes to `docs/.vitepress/lib/rendered/graph.json` for the site to draw on the methods page. The drawing therefore follows the functions the same way the run order does, so a step added to a steps module reaches the page and a step removed leaves it, and `repo:audit` fails the row where the file has drifted from the package.

## Data Access

| **Source** | **Arrives Through** | **Credential** | **Lands Under** |
|---|---|---|---|
| SWOT granules | `earthaccess`, with `mise run data:login` checking a typed credential against Earthdata and then writing the `urs.earthdata.nasa.gov` entry itself at the path `earthaccess.auth.netrc_path()` returns, so later fetches skip the prompt | *A free NASA Earthdata account, read from `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair, or `~/.netrc` in that order, never entering the repository, the `[env]` block, or a task file* | `data/` through a fetch task |
| The gauge series | The NERACOOS ERDDAP through `erddapy` where a station publishes there, or the stakeholder's files placed by hand at the path the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page names | *None, or the stakeholder's handoff* | `data/`, never committed, with that page saying how to obtain a provided file and where to place it |
| The NOAA station metadata | The CO-OPS Data API, read by `mise run data:catalog` into the station catalog | *None* | `src/tidemark/gauges/` |

A sample cleansed of anything the stakeholder has not cleared may be committed under `tests/<subpackage>/fixtures/` where a test needs a real shape to read, kept small enough that a reviewer can read it, per `testing.md`.

## The README

The README carries the quick hits a reader needs before cloning, and the site under `docs/` does the explaining, so a fact a page states in full reaches the README as a link to that page rather than as a second copy. It opens on the identity's logo, set in the title `docs/assets/title.svg` draws, and then one row of linked badges, each pairing a glyph under `docs/assets/badges/` with a shields.io pill in Toronto, as `visual-identity.md` → Logo sets out, because the first screen a reader meets on GitHub is then the project's own mark and its live figures. Its sections land in this order:

1. **About**, a statement of what the project tests in the stakeholder's own vocabulary, which gauges it compares against which standard, and one sentence on what the site explains
2. **Aims**, the framing paragraph and a numbered list of the questions the work puts to the data, in the order it answers them, each claim resting on a study carrying its footnote per `CLAUDE.md` → Citing a Study
3. **Quickstart**, meaning mise's own installer for each shell, labeled by platform, followed by the clone, `mise install`, the first command, and `mise doctor project`, with nothing assumed beyond a terminal, then a link to the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page for the checks, the login, and the data directory
4. **Development**, naming `mise verify` and the tasks reached for most, and pointing at `.github/CONTRIBUTING.md` for the workflow and the checks a pull request runs
5. **Documentation**, one row per section of the site, linking to its overview
6. **Results**, once the first finding lands, one sentence per finding linking to the site page that presents it, since the figure, the task that reproduces it, and its interpretation live on the site under `writing-style.md` → Results Prose
7. **Attribution**, citing every data source, the stakeholder, and the instructor

A README instruction is a command a reader pastes, so it is exact. A link from the README into the site takes the deployed address (*`https://tidemark.fyi/reproduce/clone`*), because GitHub shows a relative link to a page's Markdown as that file's source rather than as the page. No row checks such a link, since `site:linkcheck` runs with no network, so renaming a page takes a search of the README for its old address.

## Never in the Repository

| **Never Committed** | **Why** | **Mechanism** |
|---|---|---|
| A notebook | The class rules `.ipynb` files out for projects | *Prototyping happens in a scratch file under a `mktemp -d` directory, and the answer lands as a function* |
| Data | GitHub warns at 50 MB and blocks a file over 100 MB, and a stakeholder's series must never sit in history | *`data/` is gitignored past its `.gitkeep` and filled by tasks and by the record `tidemark run` keeps* |
| A credential | The Earthdata login belongs to the reader | *The file `earthaccess.auth.netrc_path()` names, or an environment variable the site's **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** page names, with `.dodsrc` and `.urs_cookies` gitignored because `earthaccess` writes both under the home directory and copies the first into the working directory on Windows* |
| Build output and caches | A rerun regenerates them | *`.venv/` and `.cache/` are gitignored from the first commit* |
| A paper's PDF | The DOI its entry in `docs/references.bib` carries resolves to the publisher's page, and a paywalled paper's license bars redistributing it | *The parent-level `docs/papers/`, outside every clone, so no ignore rule is needed* |

A large file committed by accident is removed from history rather than merely deleted, which is the expensive lesson the class warns about.

## The Six-Month Rule

Before a release is called ready, prove it reproduces from nothing:

1. Run `git fetch origin` as a call of its own from a checkout of the clone, which brings what GitHub holds into the bare clone
2. Read the commit GitHub holds for the branch with `gh api repos/nucapstone/tidemark/branches/<branch> --jq .commit.sha`, as a call of its own
3. Clone the bare clone into a fresh temporary directory outside the workspace and check out the commit step 2 printed, which the clone holds once step 1 has fetched it, since a local clone carries every object the bare clone holds and an agent inside the sandbox cannot clone the private repository from GitHub itself
4. Unset `FORCE_COLOR`, `CLICOLOR`, and `COLORTERM` and set `TERM=dumb`, so the scratch shell prints the way the runner does
5. Run `mise trust`, so the clone's config is trusted under mise's paranoid mode too, where every non-global config needs explicit trust
6. Run the block of the README's quickstart that follows mise's installer under `mise x --`, since the scratch shell has not activated mise, then `mise verify`
7. Run the data tasks and the subcommands the README names

```bash
scratch=$(mktemp -d /tmp/tidemark-<issue>-repro.XXXXXX)
git clone ~/Documents/Projects/tidemark/.bare "$scratch/repo"
cd "$scratch/repo" && git switch --detach <sha> \
  && unset FORCE_COLOR CLICOLOR COLORTERM && export TERM=dumb \
  && mise trust && mise install && mise x -- tidemark && mise verify
```

The runner sets none of the color variables, whereas the agent's shell exports `FORCE_COLOR=3`. `rich`'s `Console.is_terminal` returns true whenever `FORCE_COLOR` is non-empty, even for a console writing into a buffer, so a console built without `color_system=None` writes escape codes the runner never prints. `no_color=True` alone removes the color and keeps the bold, so a snapshot recorded in that shell holds bold codes the runner's output lacks. `TERM=dumb` in turn stops `rich` from choosing a color system when a command writes to a real terminal. Paste the block whole, because an `unset` applies only to the commands that follow it in the same shell. The clone is a full install of both toolchains, so `mv "$scratch" "$scratch.junk"` runs once its result is reported, and the sweep removes it when the turn ends, per `.claude/docs/git-workflow.md` → Clearing Scratch.

`mise doctor project` serves a different purpose, in that it reports whether the machine in front of a teammate meets the requirements a clone carries, one check per requirement declared under `[doctor.checks]` in `.mise/config.toml`. It stays out of the block above on purpose, because the Earthdata check finds no credential in a scratch shell and would stop the chain at its first failure. Run it separately when the question is what a machine lacks rather than whether the repository reproduces.

The site suite holds each drawing under `docs/pages/figures/` against the one `mise draw` writes, so a drawing that differs fails `mise verify`. This check runs in `/deliver` before the PR opens and again once the branch is pushed, because a clone that reproduces is what the instructor and the stakeholder both read.
