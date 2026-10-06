# Testing

*Tidemark* is a research repository, so its suite has to pin what each analysis step guarantees, prove a result reproduces, and stay fast enough to run on every pull request. This file sets out the testing strategy that serves those aims, covering the kinds of test and which apply here, the layout and the fixtures, the marks and the configuration, the packages the suite runs on, and the discipline around snapshots, coverage, and live data.

## Kinds of Test

| **Kind** | **Pins** | **Tool** | **Status Here** |
|---|---|---|---|
| Unit | A pure function's contract on small inputs, such as an interpolation window or a datum shift | pytest | *The default shape of every test* |
| Property-based | An invariant that holds for every generated input, such as a datum round trip returning within tolerance or a matchup's interpolation landing between its neighbors | Hypothesis | *Running on the request identity in `tests/storage/store.py`, over arbitrary text no table of cases could reach* |
| Snapshot | A rendered surface a diff reviews, such as the CLI help text or a small result table | syrupy | *Running, on the help text, on the `gh` commands each draft path runs, and on the commands the bump runs* |
| Smoke | That the package imports and the command returns its version | pytest | *Running, as `tidemark --version` through the app* |
| Integration | Two or more steps over small committed fixtures, such as one clipped SWOT granule and one week of a gauge's series | pytest with `tests/<subpackage>/fixtures/` | *Lands with the first data issue* |
| Regression | A committed number or figure that a rerun must reproduce | syrupy for a table, `pytest-mpl` for a figure | *Lands with the first figure, where `pytest-mpl` is chosen or declined then* |
| End-to-end | The pipeline tasks from a fresh clone through to the figures | The six-month rule at `reproducibility.md` → The Six-Month Rule | *Runs in `/deliver` rather than in the suite* |
| Live | A fetch against NASA Earthdata, the NERACOOS ERDDAP, or the NOAA CO-OPS API | pytest with the `network` mark | *Deselected by default, run by hand before a release* |

A research repository leans on the snapshot and regression kinds more than a service does, because the question is whether a number is right and stays right rather than whether a request succeeds.

## Layout and Naming

| **Path** | **Holds** |
|---|---|
| `tests/conftest.py` | The Hypothesis profiles, the autouse `isolated` and `environment` fixtures, the collection hook that hands pytest-socket's `enable_socket` mark to every `network` test, the pytest-xdist hook that runs a call naming the paths it tests in one process, and the shared fixtures listed under The Shared Fixtures below |
| `tests/<subpackage>/conftest.py` | The fixtures that folder's tests alone request, listed under One Folder's Fixtures below |
| `tests/<subpackage>/<module>.py` | One module per module under test, mirroring `src/tidemark/` and named with no `test_` prefix, so `tests/cli/app.py`, `tests/gauges/schemas.py`, `tests/geodesy/datums.py`, `tests/identity/schemas.py`, `tests/storage/store.py`, and `tests/swot/schemas.py` |
| `tests/common/` | The helpers a test module imports, on the import path through `[tool.pytest].pythonpath`, meaning `common/hooks.py` holding the repository root the hooks resolve, `.mise/config.toml` parsed once as `MISE`, the `Command` record that runs a task or a check it declares through the interpreter the body's shebang names or else the `sh -o errexit -c` mise runs a check through, and the `Payload` record that builds one payload per hook event and routes it to its hook, `common/audit.py` holding the `Copy` record the `audited` fixture returns beside `Altered`, which pairs one edit to a file the audit reads with the check run over the edited copy, `common/cli.py` holding `CliRun`, `invoke`, and `account`, which poses the login `earthaccess.login` returns, beside `rejection` and `unavailable`, the errors it raises when Earthdata turns a login down or a source holds none, `common/docs.py` holding `StaleRegion`, the type of the function the `stale` fixture returns, `common/granules.py` holding a granule as the Earthdata listing returns it, a whole SWOT pass written as NetCDF the way PO.DAAC's archive serves one, from the bytes `packed` builds once per process for each pass, and stand-ins for `earthaccess.download`, which writes such a pass for each address it is given, for `earthaccess.search_data`, and for the session a thread holds on PO.DAAC's OPeNDAP service, which answers a pass's DMR and the lines a constraint names out of that whole pass, building each distinct answer once per process through `served`, so a fetch runs offline, `common/services.py` holding the responses each station-catalog service answers with, beside the readings and the Parquet response the ERDDAP answers a series query with, so a test exercises the real request path offline and poses a malformed answer as easily as a well-formed one, `common/steps.py` beside `common/failing.py` holding the stand-in analysis steps the pipeline's tests run in place of the real ones, the second holding the steps whose result breaks the check it is under, `common/graphs.py` holding `built`, which builds the graph over the modules it names, or the graph the package ships, once for the whole run, so a test draws its cases from the steps that graph declares, `common/tables.py` holding `tabulated`, which checks the header, the rule beneath it, the row order, and the cells of every table a page carries, and `common/tasks.py` holding `TaskLoader`, the type of the loader the `load_task` fixture returns, beside `Lister`, the type of the function the `listed` fixture returns, `ManifestWriter`, the type of the writer the `manifest` fixture returns, and `Placer`, the type of the function the `placed` fixture returns |
| `tests/hooks/<module>.py` | One module per module under `.claude/hooks/`, pinning the verdict each payload must produce, with `paths.py` covering how the path model resolves its own root, the workspace, the entry, and the worktree beside it that holds a written file, `advice.py` proving every advisory and denial the table declares is reachable, and `settings.py` running the routing script end to end through `/bin/sh` and pinning that `build` sets no `disable-model-invocation` while `.claude/settings.json` lists it by its name alone |
| `tests/<subpackage>/fixtures/<module>/` | The syrupy snapshots, one plain `.txt` file per test named after it, committed and reviewed as diffs |
| `tests/<subpackage>/fixtures/` | The small committed inputs an integration test reads, landing with the first data issue, each cleansed of anything the stakeholder has not cleared and small enough that a reviewer can read it. They sit at the subpackage's own level so a snapshot directory named for a module never collides with one (*`tests/gauges/fixtures/one-week-of-portland.csv` beside `tests/gauges/fixtures/schemas/`*) |

- A test name says what it pins (*`test_version_reports_installed_package`*) rather than what it calls
- A fixture is typed and sits where Fixtures and Stand-Ins below places it. A fixture whose value no case changes is scoped to the module where one module reads it and to the session where several do, and returns a frozen or read-only value, whereas a fixture a case writes into, changes, or patches through is scoped to the test. Each worker builds a fixture scoped to the session once for itself and a fixture scoped to a module once for the module it runs, so a wider scope shares a value within one process alone, and a directory such a fixture writes into sits under `tmp_path_factory`, which gives each worker a directory of its own. Such a fixture is built after the autouse `isolated` fixture has isolated the whole run and before `environment` gives a test its own directories, so it reads the checkout under the same variables a test runs under
- A test takes a fixture whose value it never reads, such as `data` pointing the store at the test's own directory, through `@mark.usefixtures` rather than as a parameter, so its signature names only what its body reads
- A test covers one behavior and takes its cases through `@mark.parametrize`, so a failure names the case that broke. Each case carries a readable id, which pytest takes on its own from a string, a number, `True` or `False`, `None`, an enum member, or a class's or function's own name, and which any other case takes from `param(..., id=...)`. Two cases that pin distinct guarantees stay two named tests, per `false-positives.md`
- A test draws its cases from the package's own declarations wherever one exists (*the steps `Graph.declared` names, the tables `Schedule` declares, the wrappers `Wrapper.known` declares*) rather than from a list written beside them. It never loops over its cases inside its body or asserts `all(...)` over a declared collection, since a failure there names no member
- A test never hits the network without the `network` mark, never reads outside its own subpackage's `fixtures/` and `data/`, and never depends on the order it runs in

## Fixtures and Stand-Ins

pytest finds a fixture by searching from the test upward through the conftest files above it, per its [fixture reference](https://docs.pytest.org/en/stable/reference/fixtures.html#conftest-py-sharing-fixtures-across-multiple-files), so where a fixture is declared decides which tests reach it and where a reader looks for it. The rules below place each fixture and choose what stands in for a library or a command.

- A fixture lives in the conftest nearest all the tests requesting it, meaning a module's own fixture stays in that module, one folder's fixture sits in that folder's `conftest.py`, and `tests/conftest.py` keeps the isolation and the fixtures two or more folders read
- A value two or more cases compute the same way, or one case computes more than once, comes from one shared fixture, such as `outputs` and `references` in `tests/conftest.py`, `reference` in `tests/docs/commands.py`, and `stand_in` in `tests/hooks/settings.py`
- Repeated work a fixture cannot reach, because package code or a stand-in runs it inside the call a case makes, is cached where it runs through `functools.cache`, keyed on every input the result depends on, as `Title.from_svg` keys a measurement on the bytes of the file it reads and `packed` and `served` in `common/granules.py` key a pass and an answer on what a case sets
- A fixture name means one fixture across the suite, so a module's own fixture takes a name no conftest above it declares, unless it extends that fixture, as `archive` in `tests/cli/fetch.py` extends the root one
- Setup taking arguments is a factory fixture, which returns the function a test calls with them, per pytest's [factories as fixtures](https://docs.pytest.org/en/stable/how-to/fixtures.html#factories-as-fixtures), and its type is declared in `tests/common/` as soon as two or more modules request it
- Patches that belong together move into one fixture, which takes the value a case differs by as an [indirect parameter](https://docs.pytest.org/en/stable/example/parametrize.html#indirect-parametrization) and falls back to a default through `getattr(request, "param", ...)` where a case names none
- `autouse` is kept for isolation, meaning the root `isolated` and `environment` fixtures and the free space `tests/hooks/conftest.py` sets for the disk advisory
- A maintained pytest plugin, or pytest's own tool, takes the place of a hand-built stand-in, so a command a Python task runs goes through `pytest-subprocess`, a clock goes through time-machine, a patch goes through `monkeypatch`, and a fixture scoped wider than one test patches through `MonkeyPatch.context()`
- `unittest.mock.patch.object` stays only where a test asserts how its stand-in was called
- `monkeypatch.setattr` takes the module object and the name of the attribute rather than a dotted string, reaching the module through `from <package> import <module>`, or otherwise through:

   - An `as` alias, where the test module declares the module's name at its top level, as `tests/hooks/sweep.py` does for its `sweep` fixture
   - `importlib.import_module`, where the module sits at the top of the import path, as `task_io` does, or where a function in the test module takes the name as a parameter or a variable, as a case in `tests/figures/theme.py` binds `theme`
   - `importlib.import_module` as well, where the package binds the name to something else, as `tidemark.cli` binds `login` to the command

## The CLI Pattern

`tests/common/cli.py` holds the `invoke` runner, which a CLI test imports and calls directly:

| **Piece** | **Does** |
|---|---|
| `invoke(*argv)` | Runs the cyclopts `app` with `argv` through one rich `Console` per stream, passed as `console` and as `error_console`, so the line a command returns and the message it writes land in captures of their own. It then reads the exit status from the `SystemExit` the app raises after every invocation through `pytest.raises`, which fails the test when the app returns without exiting. It returns a frozen `CliRun` with `code`, `errors`, and `output`, beside the `reported` and `unwrapped` properties that collapse each stream's whitespace for a one-line comparison |
| `Console(emoji=False, highlight=False, markup=False, width=80)` and `console.capture()` | The shape each console the runner builds takes, carrying the emoji, highlight, and markup settings the app builds its own console with, so a test reads what a terminal would show. Neither writes any ANSI style, bold as well as color, because the autouse `environment` fixture clears `FORCE_COLOR` and `TTY_COMPATIBLE` and sets `TERM` to `dumb`, so a snapshot compares byte for byte whatever the shell sets, while the command keeps its styling and terminal width for anyone running it |

A CLI test pins what *Tidemark* defines on the command, meaning the help text its docstrings render, the version its metadata carries, and the settings the consoles it builds carry, and leaves the parsing cyclopts owns (*rejecting an undeclared token, a help flag winning over the tokens beside it*) to cyclopts's own suite.

### The Shared Fixtures

Each fixture below lives in `tests/conftest.py`. The autouse `isolated` fixture clears every shell variable the `Withheld` record there names for the whole run, each under the group whose docstring says what it holds, before any fixture scoped to a module or the session is built, and the autouse `environment` fixture clears them again for each test and points `HOME` at an empty directory the test owns inside the one `isolated` makes.

| **Fixture** | **Returns** |
|---|---|
| `answering` | A function pointing a record's session at a stand-in returning canned responses without a network call, typed as `Answering` from `common/services.py` |
| `archive` | The stand-in for `earthaccess.download`, which a case sets to fail a file, to write one no NetCDF reader opens, or to move one far from every gauge by naming it |
| `audited` | A `Copy` of every file the repository audit reads, entered as the working directory and trusted for mise, in which a case alters one file before running a check over the copy, or runs a task there, so a file the task writes lands in the copy |
| `clone` | The `data` store with the directory above it made a git clone, holding one commit of a `uv.lock` beside the repository's own `.gitignore`, so a recorded run reads its revision from a clone of its own |
| `data` | A `Store` rooted at a temporary directory, with `Store.repository` pointed there so a command building its own `Store` finds the same root |
| `isolated` | The isolation the whole run takes before any wider fixture is built, autouse and scoped to the session, beside the directory, one per worker, that the autouse `environment` fixture makes each test's home, ledger, and scratch directories in through `tempfile.mkdtemp`, outside every `tmp_path`, since `tmp_path_factory.mktemp` reads every entry beside a directory to number it |
| `manifest` | A writer putting the TOML text it is given into a `pyproject.toml` inside `tmp_path`, entered as the working directory, so a case reads a manifest of its own, typed as `ManifestWriter` from `common/tasks.py` |
| `outputs` | Every file `docs:render` writes, in the order the task writes them, listed once for the session as a tuple of `Output` records for every case that only reads the listing |
| `references` | The `Bibliography` `docs/references.bib` holds, read once for the session for every case that only reads its studies |
| `scheduled` | Copies of the pass schedule's Parquet files the test owns, in one directory, with every read and write pointed at them |
| `service` | The stand-in for PO.DAAC's OPeNDAP service every thread's session is pointed at, which a case sets to refuse a pass, to fail it, to cut its answer short or a line short, or to move it far from every gauge by naming it |
| `shipped` | A copy of `stations.parquet` the test owns, with every read and write pointed at it |
| `snapshot` | The syrupy assertion routed through the plain-file extension, writing under `fixtures/` |
| `stale` | A function building the stations region over a scratch page whose table is out of date, rendering the text it is given, typed as `StaleRegion` from `common/docs.py` |

The repository audit's checks are package code under `tidemark.repo`, so `tests/repo/` holds one module per module there, where `checks.py` proves every check but `RenderCheck`, whose pages the copy leaves out, can still fail over the scratch copy the `audited` fixture makes with one file altered, each case naming the check it runs, and the module mirroring each check's own pins what else that check reads. `tests/docs/inventory.py` pins the list of files `docs:render` writes. The task tests sit together under `tests/tasks/`, where `bin.py` pins that mise puts each command under `.mise/bin/` on the path of a command it runs and that each passes every argument to `uv run --exact --locked` on the program of its name in the `.venv` of the checkout holding it, and that each is a copy of `.mise/bin/tidemark`, `bump.py` pins the version and the release date the bump writes into the citation, the commands it runs, and that it writes nothing where the milestone is missing, the milestone listing cannot be read, or the citation lacks a line the bump rewrites, `cut.py` pins which of the create, refresh, and deny paths the draft cut takes from every page of the release listing, `doctor.py` runs each check in `mise doctor project` that goes through `uv run` out of `.mise/config.toml`, through `sh -o errexit -c`, the shell mise runs a check through, pinning that it fails a clone carrying the manifest but no `.venv` and leaves no `.venv` behind, `labels.py` pins which labels on the repository the labels task lists for the user to keep or delete by hand and that a refused label write stops it, `lint.py` pins that `gha:lint` runs zizmor over `.github/` as annotations under GitHub Actions and as zizmor's plain report otherwise, with any argument it receives ahead of the folder, exits with zizmor's status on a finding, that a change to a workflow or to the composite action starts a `🌊 CI` workflow run, and that the step running each `🌊 CI` row's command hands zizmor the workflow token, `lock.py` pins that `lock:check` reads `uv.lock`, each task script's lockfile, and `docs/bun.lock` against their manifests and the published advisories, that it fails where `mise lock` rewrites `.mise/mise.lock` or logs a tool it failed to resolve while leaving the lockfile's bytes and modification time as it found them, that a clean run writes nothing to the lockfile, that a missing lockfile fails the task and stays missing even beside an older snapshot, and that it stops on a finding from `uv audit`, `bun audit`, `mise lock`, or the locked install, running the task over the scratch copy the `audited` fixture makes, `prune.py` pins which cache entries the prune task treats as replaced, the `gh` command it runs to delete one, and what it prints when GitHub accepts or refuses the delete, `render.py` pins the run that rewrites a drifted page and the check that reports one without writing, `reuse.py` pins which coverage reports the reuse task unpacks from the runs on the merged pull request's head, the outputs and downloads it runs for each, that a refused read of the pull request or a refused download stops it, how the `🌊 Build` job skips and links each reused suite, and the read permissions that job holds, `rulesets.py` pins the `gh` commands the rulesets task sends for each ruleset it declares, updating one the repository already carries on any page of its listing and creating one it lacks, the endpoint, the method, and the body each setting in `.github/settings.toml` is sent with, whether the Pages site is updated or created, and the rulesets, the settings, and the bare domain of the homepage it reads, `shells.py` pins that an inline task spanning more than one line opens on a shebang, `summarize.py` pins the exit status each gate's summary returns for the job results it reads, that a result outside `Result` stops it, and that a template compares a job's result and the cut's path through their sets, `task_io.py` pins the command each call to `gh` spells, that every run of it sends its body on stdin, empty or not, and which runs raise on a nonzero status, the file a workflow step's outputs and summary append to, the `name=value` line each output takes and the value spanning two lines it refuses, what the manifest reader returns, the pages a listing joins, the record `picked` builds from a payload, the words each closed set holds and the status each path of the cut ends on, the template a workflow's summary takes, that the module carries no execute bit, and that it, `gha:cut`, and `gha:prune` import the standard library alone while `gha:summarize` imports `minijinja` beside it, `total.py` pins how the pooled total rounds, which report each suite's totals come from, how a reused summary holding what coverage never writes stops the task, and how the history extends and refuses a failed read, and `workspace.py` runs the linking task out of `.mise/tasks/workspace/link` and the `workspace` check in `mise doctor project` out of `.mise/config.toml` through the interpreter the task's shebang names and the `sh -o errexit -c` mise runs the check through, pinning which pieces land at the workspace root, what stops the task, and what the check reports in a worktree and in a plain clone, per Task Scripts below. `tests/attributes.py` pins that every tracked file checks out with LF line endings whatever the platform's own setting, and `tests/isolation.py` pins the shell variables and home directory each test starts without, the block on a connection outside the `network` mark, and the mark a `network` test receives.

### One Folder's Fixtures

Each fixture below lives in the `conftest.py` of the folder its row names, which every module in that folder reaches and no module outside it does.

| **Fixture** | **Folder** | **Returns** |
|---|---|---|
| `authenticate` | `tests/cli/` | The mock standing in for the `authenticate` function `tidemark.cli.login` imports from `earthaccess`, built from its signature, whose return values a case sets and whose calls a case reads |
| `axes` | `tests/figures/` | The empty axes of a chart with the shipped theme in force until the test ends, on a figure built without pyplot so no test reaches a plotting backend |
| `checkout` | `tests/hooks/` | The root the hooks resolve a written file against |
| `free` | `tests/hooks/` | The free space the disk advisory reads, set for every hook test to a pebibyte, well above the floor, unless a case names fewer bytes through an indirect parameter |
| `linked` | `tests/hooks/` | The `workspace` with the `.claude` directory above the posed worktree holding `agents` and `skills` directories, the state a session started there reads unless a case leaves one of those directories out |
| `listed` | `tests/tasks/` | A function answering the read of every page of a GitHub listing a task makes through `gh` with the pages it is given, so a task test names the listing's path and its pages, typed as `Lister` from `common/tasks.py` |
| `load_task` | `tests/tasks/` | A loader that imports a task script under the worktree root as a module |
| `placed` | `tests/tasks/` | A function writing the shell script it is given as the stand-in for each command it names, in a folder of the test's own put first on the path apart from `tmp_path`, and returning that folder, typed as `Placer` from `common/tasks.py` |
| `scratch` | `tests/hooks/` | A directory outside every checkout, for a file no rule matches |
| `terminal` | `tests/cli/` | A terminal attached to the standard input `tidemark.cli.login` reads, where the prompt `tidemark login` opens ends on the value a case names through an indirect parameter |
| `workspace` | `tests/hooks/` | The workspace above a posed worktree, so a parent-level rule reads the same in a worktree and in a plain clone |

## The Hook Pattern

`tests/common/hooks.py` holds the `Payload` record, which a hook test builds and then reads a verdict off:

| **Piece** | **Does** |
|---|---|
| `Payload.bash`, `Payload.edit`, `Payload.session`, `Payload.skill`, `Payload.slash`, and `Payload.tool_call` | One classmethod per hook event, each returning a frozen `Payload` whose `body` is the JSON Claude Code sends, so a case names the call it poses rather than assembling a dictionary field by field |
| `Payload.from_agent` | The bare `PreToolUse` payload of one session's main agent, taking any other top-level field as a keyword, so a ledger case poses a second agent or a second session without rebuilding the payload |
| `payload.verdict` | The verdict the routed hook module returns, resolved through the same `[[routes]]` tables `hooks.route` reads, so a payload wired to the wrong module fails here rather than passing against a hook called directly |
| `payload.reply(verdict)` and `payload.context(*keys)` | What `Verdict.reply` prints for a verdict under that payload, and the added context alone where a case reads only the advisory text |
| `payload.request` | The body read as the `Request` every hook reads, so a case exercises the same validation `hooks.route` runs and a key read under the wrong name fails here rather than reading as a default |

A hook test pins the verdict a payload must produce, and `tests/hooks/advice.py` pins as well that every advisory and denial `advice.toml` declares is reachable, so a rule that stops firing fails a case rather than going quiet.

## Task Scripts

A task under `.mise/tasks/` sits outside `[tool.coverage.run].source`, and CI runs it on every pull request while the audit's `TaskCheck` validates its definition, so a task that crashes already fails a visible row. A pytest case therefore covers what a workflow run cannot show, meaning what a task decides from its inputs and the verdict a gate job exits with, since a decision or a status that flips passes without a visible symptom. Any logic a task needs beyond that moves into `src/tidemark/`, where coverage measures it, leaving the task a thin wrapper, which is why the audit's checks sit in `tidemark.repo`. `.mise/tasks/gha/task_io.py`, the module holding the input and output the GitHub tasks share, sits beside the tasks instead, because `gha:cut` and `gha:prune` import it on the runner's own `python3`, where no `tidemark` is installed, so `tests/tasks/task_io.py` pins what it provides and holds it, `gha:cut`, and `gha:prune` to the standard library.

## The Site's Suite

The TypeScript under `docs/.vitepress/` has a suite of its own, because coverage.py cannot measure it, and the `🥽 Vitest` row gates it the way the `🤿 Suite` row gates the package. `.claude/docs/typescript-style.md` → Test Tree sets how a case is written, and the table below is what runs it.

| **Piece** | **Where** | **What It Does** |
|---|---|---|
| Vitest | `docs/.vitepress/vitest.config.ts` | Collects `docs/.vitepress/tests/**/*.test.ts`, runs each file on a worker thread rather than in a forked process while keeping each file isolated, since VitePress hands one Markdown renderer to every caller in a process, shuffles their order the way `pytest-randomly` shuffles the package's, fails a case that makes no assertion, registers the suite's own matchers, restores every mock and stubbed variable after each case, writes a snapshot beside its test file rather than under a directory named for the tool, and under GitHub Actions adds the reporter that annotates a failing line |
| Coverage | The same file | Vitest's v8 provider over `docs/.vitepress/lib/` and `docs/.vitepress/theme/`, failing below **95%** on statements, branches, functions, or lines, with the JSON summary `repo:tally` pools and the HTML report under `.cache/coverage/site`, written whether or not a test failed, and titled and colored by the reporter in `lib/config/coverage.ts` |
| `tests/common/checkout.ts` | The suite's shared helpers | The `checkout` fixture, a scratch repository a case fills with the files it names, which a module under `lib/` then reads through the `import.meta.url` it is handed |
| `tests/common/pages.ts` | The same helpers | Every page the site builds, listed through Node's own `fs.globSync`, with `markdownOf` reading a page's Markdown, `pageFile` naming the file a route is built from, and `parsedOf` reading a page as the plate reads it |
| `tests/common/matchers.ts` | The same helpers | The `toBeHouseSentence` and `toLeadToAPage` matchers, which `vitest.config.ts` registers through `setupFiles` |
| `tests/common/measure.ts` | The same helpers | `spread`, how far apart the largest and the smallest of a set of values stand |
| `tests/common/front.ts` | The same helpers | `built`, the front page's frontmatter and the site's sidebar as the configuration's own functions build them, which a test hands a component through a mocked `useData` |
| `tests/common/plates.ts` | The same helpers | `PLATED`, every section's plate loaded through the modules the page loads it by, beside `mapOf`, the miniature of the page holding a section's drawing, and `platesOf`, the plates a page holds once a reader has reached the sections named |
| The stylesheets and plates plugins | The same configuration | Serves every `virtual:tidemark-*.css` sheet and every section's plate to the suite as it does to the build, so a test importing the theme resolves the stylesheets the theme imports and the plates the reading order loads |

- The published total the README's badge reads pools this suite with the package's, per `ci.md` → Coverage Is Published, Not Committed
- A theme test mocks `vitepress/theme-without-fonts`, because the default theme imports virtual modules only a VitePress build provides, so the suite pins what the theme adds and the `🪚 Build` row proves the real theme loads
- A test that renders into a document opens on `// @vitest-environment happy-dom` and mounts its component through `@vue/test-utils`, on the real component rather than a stand-in, whereas every other test runs without a DOM

## Marks

| **Mark** | **Meaning** | **Selecting** |
|---|---|---|
| `network` | Reaches NASA Earthdata, the NERACOOS ERDDAP, or the NOAA CO-OPS API | *`mise test -- -m network` runs only these, the default run deselects them through `addopts`, and `tests/conftest.py` gives each one pytest-socket's `enable_socket` mark so the socket `--disable-socket` closed is open for it* |
| `slow` | Runs longer than a few seconds | *`mise test -- -m "not slow and not network"` for a fast local run, since a second `-m` replaces the one `addopts` sets* |

Both marks are registered in `[tool.pytest].markers`, and `strict`, which turns on `strict_markers`, fails the run on any mark the table does not register.

## Configuration

The native `[tool.pytest]` table in `pyproject.toml` carries the suite's configuration, which pytest 9 reads with TOML types.

| **Key** | **Value** | **Effect** |
|---|---|---|
| `addopts` | `["--allow-unix-socket", "--disable-socket", "--dist=loadscope", "--import-mode=importlib", "-m", "not network", "--no-loadscope-reorder", "--numprocesses=auto", "-ra", "--snapshot-dirname=fixtures"]` | Every network socket is closed for every test the `network` mark does not select, whereas a Unix socket stays open for the process pool the SWOT fetch starts, the suite runs across the machine's cores on the workers the pytest-xdist row under Packages sets out, modules import through `importlib` so a same-named module can later sit under a subdirectory, the `network` mark is deselected unless `-m network` selects it, the summary lists every non-passing outcome, and syrupy writes its snapshots under `fixtures/` in place of `__snapshots__/` |
| `cache_dir` | `".cache/pytest"` | The cache lands under `.cache/` with every other tool's, per `reproducibility.md` → Caches |
| `empty_parameter_set_mark` | `"fail_at_collect"` | A `parametrize` whose list of cases comes out empty fails collection rather than skipping, so a case list read out of a file cannot quietly stop testing anything |
| `filterwarnings` | `"error"`, followed by one ignore for each defect in apache-hamilton 1.90.0 | Every warning is an error, so a deprecation in the scientific stack surfaces the day it appears rather than the day the call disappears. The release's `io/utils.py` stamps a saved file's metadata through `datetime.now().utcnow()`, an instance call to a classmethod that every file saver reaches, so every `@save_to` step would raise under the error filter. Its Parquet reader in `plugins/polars_post_1_0_0_extensions.py` passes polars the deprecated `rechunk` and `row_count_offset` arguments, which take one ignore each. Re-check each ignore against the release in `uv.lock` before removing its line |
| `markers` | `network`, `slow` | The registered marks above |
| `norecursedirs` | `["common", "fixtures"]` | The helpers and the fixtures are never collected as tests |
| `python_files` | `["*.py"]` | A test module is named for its surface with no `test_` prefix, and pytest still skips `conftest.py` |
| `pythonpath` | `[".claude", "tests"]` | `common/` imports as a package from any test module, and `hooks` imports without being installed, since `.claude/hooks/` is reached by path rather than through the manifest |
| `strict` | `true` | Every strictness option pytest 9 has, so an unknown option, an unregistered mark, an expected failure that passes, and a duplicated parametrize id each fail the run |
| `testpaths` | `["tests"]` | The suite root |

Coverage runs through `[tool.coverage.run]` with `branch = true`, `source = [".claude/drafts", ".claude/hooks", "src/tidemark"]`, and the data file at `.cache/coverage/data`. The hooks sit inside the gate rather than beside it, because they decide every editing tool call and a dropped branch there would otherwise pass the `🤿 Suite` row unseen.

## Packages

Every version below is the one `uv.lock` resolves today, so verify a claim about a package against `mise x -- uv run --locked python -c` and the installed docs rather than memory.

| **Package** | **Version** | **Role** |
|---|---|---|
| pytest | 9.1.1 | The runner, with the native `[tool.pytest]` table |
| pytest-cov | 7.1.0 | Coverage through `--cov`, failing the run below `fail_under` and printing the per-file table in the terminal |
| coverage | 7.16.1 | The `Numbers` record and the rounding `repo:tally` pools both suites' totals through, declared because the task imports it directly rather than through pytest-cov |
| Hypothesis | 6.168.5 | Property-based tests, with Hypothesis's built-in `ci` and `default` profiles tuned in `conftest.py`. Every worker reads and writes the one storage directory under `.cache/hypothesis/`, where no worker reads another's half-written cache from 6.168.2 on, the release that writes the cache of constants Hypothesis collects from the source in one atomic step |
| syrupy | 6.1.1 | Snapshots, through the `snapshot` fixture and the `--snapshot-update` flag |
| time-machine | 3.5.1 | The `time_machine` fixture, which moves the clock every `datetime.now` and `time.time` call reads to the instant a case names and holds it there through `move_to(..., tick=False)`, so `tests/gauges/series.py` runs each fetch at one pinned instant |
| pytest-socket | 0.8.1 | Closes every network socket through `--disable-socket` in `addopts`, and leaves a Unix socket open through `--allow-unix-socket`, because Python 3.14's default `forkserver` start method on Linux reaches its server over one whenever a process pool starts a worker. `tests/conftest.py` hands the network socket back to a `network` test through the `enable_socket` mark. Its `SocketBlockedError` warns before it raises, and the suite's `filterwarnings = ["error"]` turns that warning into the error a blocked call reports |
| pytest-randomly | 5.0.0 | Shuffles the order every run and seeds the random generators, so an order dependence surfaces. The controller prints the seed and hands it to every worker, so each worker collects the same shuffled order and runs its modules in it. `mise test -- --randomly-seed=<seed>` shuffles a run again by that seed, `mise test -- -n 0 --randomly-seed=<seed>` runs the whole of that order in one process, and `mise test -- -p no:randomly` disables the plugin |
| pytest-xdist | 3.8.0 | Runs the suite across the machine's cores through `--numprocesses=auto`, one worker per logical core the process may run on, a count pytest-xdist reads from `os.sched_getaffinity` on Linux and `os.cpu_count` on macOS because `uv.lock` carries no psutil to count physical cores. `--dist=loadscope` sends each module whole to one worker so a fixture scoped to a module is built once, and `--no-loadscope-reorder` hands the modules out in the order pytest-randomly shuffled them rather than the module with the most tests first. pytest-cov combines every worker's data into the one report and syrupy merges every worker's snapshot report, while pytest-xdist skips itself under `--collect-only`, so `mise collect` lists every name from one process. A run naming the paths it tests, such as `mise test tests/cli/app.py`, runs in one process, because the `pytest_xdist_auto_num_workers` hook in `tests/conftest.py` starts no workers where `config.args_source` reads the paths off the command line, whereas `mise test`, `mise cover`, and CI take them from `testpaths` and keep one worker per core. `-n` naming a count reaches no hook, so `mise test -n 4 tests/cli/app.py` still runs on four workers, `-n 0` runs one process wherever a run needs one, and `PYTEST_XDIST_AUTO_NUM_WORKERS` sets how many workers `auto` starts for a run the hook leaves to pytest-xdist |
| pytest-subprocess | 1.6.0 | The `fp` fixture, which answers each command a task runs through `subprocess` with the stdout or exit status a test registers for it and records every call in `fp.calls`, so `tests/tasks/bump.py`, `tests/tasks/cut.py`, `tests/tasks/labels.py`, `tests/tasks/prune.py`, `tests/tasks/reuse.py`, `tests/tasks/rulesets.py`, and `tests/tasks/task_io.py` run the bump, the draft cut, the label sync, the prune task, the reuse task, the ruleset sync, and the input and output the GitHub tasks share against faked `uv`, `git`, and `gh` commands. A command the test never registered raises `ProcessNotRegisteredError`, and registrations matching one command are answered in the order they were added |
| pyyaml | A runtime dependency | Parses the workflows and the composite actions' `action.yml` files that `Tree` in `tidemark.repo` reads, both for the audit and for `tests/repo/` over its scratch copy |
| rich | A runtime dependency | The `Console` the app builds in `src/tidemark/cli/__init__.py`, the prompt `tidemark login` reads a credential through, and the two consoles `invoke` captures from, declared under `[project].dependencies` because the package constructs each itself rather than reaching one through cyclopts |
| pytest-mpl | Proposed, not installed | Figure comparison against a committed baseline, a bounded pick the first figure issue makes |

### Hypothesis Profiles

| **Profile** | **Loaded When** | **Settings** |
|---|---|---|
| `ci` | *Hypothesis detects a CI runner, `GITHUB_ACTIONS=true` among the variables it reads* | Hypothesis's own CI settings (*a fixed seed, no deadline, no example database, the reproduction blob printed, the `too_slow` health check suppressed*) with `max_examples=200` |
| `default` | *Otherwise* | Hypothesis's own default settings with `max_examples=25` and no deadline, so a heavily loaded machine fails no test a runner passes |

A property test earns its place only where it pins what a table of cases cannot, such as the request identity `tests/storage/store.py` holds over arbitrary text, whereas a property turning on a few fields of a row or reaching its extreme at a boundary takes a table of cases. It states its invariant in its docstring and filters its strategy only where the invariant genuinely excludes an input, since a filter that rejects most examples is a strategy to reshape rather than a filter to keep.

## Snapshots

1. Run the suite, and read the diff syrupy prints for any snapshot that no longer matches
2. Decide whether the change is the interface moving on purpose or a defect
3. Run `mise test -- -n 0 --snapshot-update` only for a change that is on purpose, and commit the `.txt` fixture beside the code that moved it, where `-n 0` keeps the update in one process, because syrupy warns when `--snapshot-update` runs across workers and the suite's `filterwarnings = ["error"]` turns that warning into an error

A snapshot is reviewed as a diff in the pull request, so its file stays small enough to read, and a table that would not fit is summarized into the numbers the write-up quotes before it is snapshotted.

## Coverage

- The `🤿 Suite` row of `🌊 CI` runs the suite under coverage through `py:cover`, which fails when the project total falls below the **95%** that `fail_under` sets in `[tool.coverage.report]` and writes the HTML report the row attaches to its workflow run, and `ci.md` → Coverage Is Published, Not Committed covers the pooled total the `🌊 Pages` workflow publishes
- A carve-out is allowed where a test would be contrived, covering a branch that only a live network call reaches and a plotting call whose output a figure regression test covers instead, and each carve-out is named in the pull request's Implementation Notes
- A test is never added only to clear the coverage gate, because the headroom above the threshold exists so genuinely hard-to-test additions do not force fake coverage

## After the First Data Issue

1. A fixture under the reading subpackage's `fixtures/` per source, one clipped SWOT granule over one gauge and one week of one gauge's series, committed once the stakeholder clears the sample
2. An integration test per step reading those fixtures, so the loader, the pixel selection, and the matchup each have a real shape to run over offline
3. The first `network` test, marked, against the live source the fixture was cut from
4. `pytest-mpl` and a baseline directory for the first figure, evaluated against syrupy on the figure's underlying table before it is adopted
