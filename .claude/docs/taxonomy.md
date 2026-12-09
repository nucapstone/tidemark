# Taxonomy and Naming Conventions

This file records how *Tidemark* names a label, a subpackage, a CLI subcommand, a mise task, a config key, and an environment variable, beside the one meaning each word naming a process keeps. A new name is checked against this file before it lands, and the change that introduces one updates this file in the same stroke when it sets a fresh precedent.

## One Word per Process

A word that names what a command or a task does keeps that one meaning on every surface the repository carries, meaning the code, the pages under `docs/`, the instruction files, and the skills, so a reader who meets it anywhere knows which process it points at. `run` is what `tidemark run` does, `render` is what `docs:render` does, `fetch` is what the fetch commands do, a pass is a SWOT pass, a step is an analysis step, and a record is the record of a run or a typed record in code.

- A second sense takes a word of its own, so a review pass is a round, a GitHub Actions run is a workflow run, and a gauge's water levels are its series.
- A sense a library or a service fixes keeps its owner's word and takes a qualifier wherever it could meet the project's own, such as GitHub's workflow step, markdown-it's renderer, or NASA's UMM record.
- A new command, task, module, or page reaches for a word no other process already holds, and a word it borrows for its first use is qualified there.

## Labels

A label is one sea-and-tide emoji, a one-word name, a hex distinct from every existing label, and a one-line description, declared in `.github/labels.toml` and synced to the repository through `mise run gha:sync:labels`. The registry is the only place they are written down, and `gh label list --repo nucapstone/tidemark` shows the live set.

| **Part** | **Rule** |
|---|---|
| Emoji | One family of sea, tide, shore, boat, and moon glyphs (*🌐 geodesy, 🌗 analysis, ⛴️ pipeline, 🦞 bug*), the same glyph naming the domain on every surface, with 🛰️ swot, the one literal instrument, and ✨ discovery the two glyphs outside the family, and 🌊 reserved for the project mark rather than any label |
| Name | One lowercase word naming the domain a change lives in, so a change is labeled by where it lands rather than by what kind of change it is. The exceptions are `🦞 bug` and `✨ discovery`, which each name a kind of work and sit beside that work's domain labels, and `🐟 classroom`, which names the course as the reason for the work |
| Hex | Six lowercase hex digits from the palette at `.claude/docs/visual-identity.md`, assigned in expected-use order and matched to the colors inside the emoji per its Label Colors section, distinct from every hex already in the registry. GitHub's dark theme lifts every label's text to a similar lightness, so the hue also stays far enough from each label's that the two texts read apart there |
| Description | One line naming what the label covers, in the voice of the rest, ending without a period |
| Category | Exactly one release-notes category in `.github/release.yml`, joined in the same change, because the `🦈 Audit` row's `LabelCheck` fails wherever the registry and the categories disagree, per `ci.md` → The Audit Row's Checks |

- The categories sit in priority order, so a pull request with two labels files under the earlier category and one with none files under *Other*.
- The set stays granular enough that a teammate can filter the tracker by role and each release's notes sort its work legibly, and no larger. A new label therefore earns its place only where an existing one would absorb work that reads as a different domain, or where a teammate filters for one kind of work across every domain.

## Groups, Subpackages, and Modules

| **Thing** | **Rule** | **Example** |
|---|---|---|
| Group | One of the few folders at the package root, named as a subpackage is, for the subject its subpackages read or produce, and landing with its first subpackage, since a group alone sits at the package root and `tests/` mirrors the groups | `sources`, `analysis`, `site`, `tooling` |
| Subpackage | Named for the thing it reads or produces rather than for a step, where a step that moves data between two subjects lives in the subpackage whose output it produces, and each subpackage lands inside a group with its first module, since no directory stays empty | `sources.swot`, `sources.gauges`, `analysis.geodesy`, `site.identity`, `tooling.cli` |
| File folder | Named in the plural for the one kind of file a subpackage keeps there beside its modules, such as tables, manifests, license texts, stylesheets, drawings, and fonts | `tables/`, `manifests/`, `licenses/`, `styles/`, `drawings/`, `fonts/` |
| Module | A noun for the role it plays inside its subpackage, so the same role name recurs across subpackages while no two classes share a name unless one is the plural of the other, and `exceptions` names the module holding each exception the subpackage raises | `schemas.py`, `catalog.py`, `records.py`, `passes.py`, `datums.py`, `exceptions.py` |
| Record class | Named for the service it reads where two subpackages describe the same kind of thing, so a reader never confuses one source's view for another's | `CoopsStation`, `UsgsLocation`, `ErddapDataset` |
| Function | A verb phrase naming the operation on a named object, the verb literal rather than figurative per `.claude/rules/writing-style.md` | `load_station`, `find_passes`, `to_navd88`, `pair_passes` |
| Shared helper | Lives in the subpackage closer to the data it handles rather than in a `utils` module, because a `utils` name says nothing about what a reader will find there | |
| Analysis step | A function in the subpackage of what it produces whose parameter names name its inputs, `config` among them, driven from `tidemark.analysis.pipeline` per `.claude/docs/reproducibility.md` | `anchors`, `crossings`, `counts` |
| Config field | One field of `PipelineConfig` in `tidemark.analysis.pipeline.config` per analytic choice, in `snake_case`, matching the `[tool.tidemark]` key of the same name in kebab-case | `radius_m` for `radius-m` |
| Release tar | One `Pack` member per body of files a command writes under `data/`, its value naming the tar `<value>.tar.zst`: the service its files come from where two services share a directory under `data/`, that directory where one service fills it, the service then the product, hyphenated, where one service fills two tars, `swot` then the product for each SWOT file a fetch keeps, and `catalog` for the answers the station catalog is rebuilt from, as `Pack` sets out | `coast.tar.zst`, `coops.tar.zst`, `coops-predictions.tar.zst`, `gnss.tar.zst`, `swot-expert.tar.zst` |

## CLI Subcommands

The `tidemark` command is the cyclopts `App` declared as `app = App(...)` in `src/tidemark/tooling/cli/__init__.py`, and it gains a subcommand for each operation a reader runs, each a typed function in its own module under `cli/` that the `App` registers by calling the decorator as a function (*`app.command(catalog)`*), whose docstring becomes its help.

| **Part** | **Rule** | **Example** |
|---|---|---|
| Subcommand | A single lowercase verb naming the operation | `fetch`, `catalog`, `run`, `cache`, `schedule` |
| Object | A noun argument where the verb takes one, so a command reads as one verb then a noun | `tidemark fetch swot` |
| Flag | A full word in kebab-case, with a single-letter short form only where the flag is typed on nearly every invocation, and no `--no-` form, since `default_parameter=Parameter(negative=())` on the `App` in `src/tidemark/tooling/cli/__init__.py` removes it from every flag | `--since`, `--station`, `--check` |
| Pairing | A subcommand runs the operation the mise task of the same purpose wraps, so the two never drift | |

## Mise Tasks

| **Part** | **Rule** | **Example** |
|---|---|---|
| Name | `<group>:<verb>`, the group being the surface the task acts on and the verb the operation, so the name reads as a sentence, and `<group>:<verb>:<object>` where one verb acts on several objects, as a subcommand takes its noun | *`py:test`, `lock:sync`, `repo:audit`, `data:fetch:swot`* |
| Alias | A one-word `alias` in the frontmatter on every developer task, keeping the short invocation, whereas a `data` task takes none, since its full name says what it acts on. A `site` task takes one only where the word names nothing else, so `site:build` and `site:proof` take theirs, whereas `site:lint` and `site:cover` take none beside `mise lint` and `mise cover`, which already name the package's, and `site:install` takes none because `mise install` is mise's own command. No alias takes the name or the short form of any other mise command either, since mise runs its own command in place of the task, so `repo:audit` answers to `mise vet`. The rule is stated rather than enumerated here, since a list of which tasks hold an alias goes stale on the next one added | *`mise test`, `mise relock`, `mise verify`, `mise build`, and `mise run data:clean` with no alias* |
| GHA plumbing | No alias under `gha/`, surfacing only as `mise run gha:<name>`, because the group holds the GitHub-side plumbing, a runner script such as `gha:cut` or `gha:summarize` expecting the runner's environment, and a registry sync such as `gha:sync:labels` naming its registry after the verb and mutating GitHub only with approval, beside `gha:lint`, which lints the workflows themselves and keeps `lint` in the sense `py:lint` and `site:lint` give it | *`mise run gha:cut`* |
| New group | Arrives with the surface it acts on rather than as a home for one task | *The `data` group, which arrived with the `data/` layout and holds `data:browse`, `data:catalog`, `data:clean`, `data:compare`, `data:downloads`, `data:fetch:gauges`, `data:fetch:geoid`, `data:fetch:gnss`, `data:fetch:swot`, `data:fetch:tides`, `data:login:aviso`, `data:login:earthdata`, `data:login:usgs`, `data:measure`, `data:pack`, `data:schedule`, and `data:update`, the `site` group, which arrived with the VitePress build under `docs/`, and the `docs` group, which holds `docs:render` for the regions a page takes from the package's declarations* |

## Config Keys and Environment Variables

- A key in `pyproject.toml` follows the convention of the tool that reads it, so a `[tool.prose]` key follows that tool's affirmative-boolean and noun-parameter shape and a `[tool.pytest]` key follows pytest's
- A key the package itself reads, once one exists, is a kebab-case noun for the value it holds under `[tool.tidemark]`, a boolean phrased affirmatively so `true` names the behavior that is on, and a set or a threshold named for what it is (*`stations`, `max-distance-km`*) rather than for the check it feeds
- The default for each setting lives once, on its field in `tidemark.analysis.pipeline.config`, beside the docstring naming where that default comes from, so the repository's `pyproject.toml` carries a `[tool.tidemark]` table only when a run needs to override a value, never to repeat the defaults
- The package reads its settings from the command line and the `[tool.tidemark]` table of `pyproject.toml` alone, in the order `PipelineConfig.settings_customise_sources` sets, and reads no `TIDEMARK_` variable, since that method leaves out the environment variables and the `.env` file pydantic-settings reads by default
- An Earthdata login is never a `TIDEMARK_` variable, because `earthaccess` reads it from the file `earthaccess.auth.netrc_path()` names or the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` variables that library documents, so every fetch reads it through the library
- A USGS key is never a `TIDEMARK_` variable either, because USGS's own `dataretrieval` clients for Python and R read it from `API_USGS_PAT`, so one export serves all three, and every request to the API reads that variable ahead of the `api.waterdata.usgs.gov` entry `tidemark login usgs` writes, in the order `UsgsLogin.sources` declares
- Code that resolves that path calls `earthaccess.auth.netrc_path()` rather than composing it, since the library's own docstring gives it as the `NETRC` variable where that is set and otherwise `~/.netrc` here and `~/_netrc` on Windows, whereas prose and a message a reader sees may still name the default they most likely have
- Writing one belongs to `tidemark login earthdata` rather than to `earthaccess`, since `Auth._environment` takes no `persist` argument and only `Auth._interactive` honors one. The command therefore writes the `urs.earthdata.nasa.gov` entry itself at the path `earthaccess.auth.netrc_path()` returns, creates `~/.urs_cookies` and `~/.dodsrc` where either is missing, as `Auth._persist_user_credentials` does, and reads the entry back through the library so the two stay equivalent. It changes only the lines of that entry, through `NetrcFile` in `tidemark.sources.credentials.entries`, since `tinynetrc` rewrites the whole file on a save
- The cache variables in `.mise/config.toml`'s `[env]` block (*`BUN_INSTALL_CACHE_DIR`, `HOOKS_STATE_DIR`, `NODE_COMPILE_CACHE`, `PLAYWRIGHT_BROWSERS_PATH`, `PROSE_CACHE_DIR`, `PYTHONPYCACHEPREFIX`*) route every tool's cache under `.cache/<tool>/`, and a new tool that writes a cache joins that block or the `[tool.*]` table that names its directory rather than writing beside the source
- `HAMILTON_CACHE_DIR` names the directory `Graph.destination` locates the analysis graph's cache in, which is `.cache/hamilton/` where the variable is unset or empty. It takes the `_CACHE_DIR` shape of those variables rather than a `TIDEMARK_` prefix, since it moves a cache rather than a setting. Hamilton itself reads no variable for its cache, so a replay sets it for each check it runs at once, under the clone's `.cache/hamilton/<check>/`
