# Python Style Guide

Mechanical Python style in *Tidemark* is whatever `prose format` produces, so line length, alignment, blank lines, import grouping, call and signature layout, collection shape, docstring framing, and alphabetization are settled by running the formatter rather than written out here. This guide covers what the formatter cannot decide, meaning how the package is laid out, how the command line is shaped, what to name a thing, when a type hint earns its place, and the polars, numpy, and xarray conventions a reproducible coastal analysis keeps.

---

## Running the Formatter

| **Command** | **What It Does** |
|---|---|
| `mise lint` | Reports every rewrite and lint finding over `.claude`, `.mise/tasks`, `src`, and `tests` without rewriting, and under GitHub Actions renders each as an annotation on the pull request, which is what the `🪻 Prose` row of `🌊 CI` shows |
| `mise format` | Applies the rewrites |
| `mise format -- --diff` | Shows every rewrite the formatter would make without writing any of them |
| `mise x -- prose rules` | Lists every rule in pipeline order |

| **Exit Code** | **Meaning** |
|---|---|
| `0` | Clean |
| `1` | Formatting would change something |
| `2` | A lint rule fired |
| `3` | A file failed to parse, including one holding syntax its `target-version` does not read |

The `🪻 Prose` row fails on any nonzero code, so a lint finding is cleared on the branch rather than deferred. The formatter reads its config from the nearest `pyproject.toml` carrying a `[tool.prose]` table, so the repository's manifest is the one table every file formats against.

### Clearing a Finding

Every rewrite the formatter makes stands, and every lint finding is cleared by giving the code a shape that needs no `# prose:` directive. Where no shape clears a finding, a spec filed on `prose` covers the case, and the narrowest directive the [suppression guide](https://prose.fyi/guide/suppression) names stands with that issue's URL beside it until the fix ships. An escape the formatter documents outside a comment is no suppression, meaning a positional-only `/` ending a run of parameters a caller orders, which [`unsorted-positionals`](https://prose.fyi/rules/lint/unsorted-positionals) drops from the run, a rule facet, and a `[[tool.prose.overrides]]` entry. A change of syntax made only to get past a rule is a suppression by another route, meaning a lambda wrapped around a callback, an `*args` the body unpacks back into names, or a rename chosen because it sorts, so each finding takes the shape the table below names instead.

| **Finding** | **Idiomatic Shape** |
|---|---|
| `unsorted-positionals` on a callback an outside API calls with arguments the body never reads | *The unread parameters folded into `*_`, as the filter passed to `sys.set_lazy_imports_filter` names the importing module, the one argument it reads, and takes the rest as `*_`, or the run ended with a positional-only `/`* |
| `unsorted-positionals` on a parameter holding what another argument already carries | *The value read from the object that carries it, as a warning's category is read as `type(message)`* |
| `unsorted-positionals` on a hand-written hook around work the standard library already wraps | *The library's higher-level tool, as `cProfile.Profile` takes the place of a raw `sys.setprofile` callback* |
| `inlinable-bindings` on a stand-in bound only to read what it recorded | *What the stand-in recorded, read off the fixture that registered it, so the test binds nothing to read once* |
| A test input whose order the formatter would sort, such as a dict written out of order | *The input derived from the ordered one, as `dict(reversed(asked.items()))` sits beside `asked`* |
| A collection whose order carries meaning | *The order kept in the literal, since `reflow-collections` folds a list onto fewer lines without reordering it, or derived from the data that carries it, such as the positions the station catalog records* |

---

## Format Rules and Lint Rules

| **Kind** | **Rules** | **Behavior** |
|---|---|---|
| Format | Alignment, blank lines, import grouping, call and signature layout, collection shape, docstring framing, alphabetization | *`prose format` rewrites the code, and the result is the house style by definition, with nothing exempt* |
| Lint | `bare-imports`, `inlinable-bindings`, `line-overflow`, `restated-types`, `signature-annotations`, `step-narration`, `unsorted-positionals`, and the constant-casing rules | *`prose check` reports and never rewrites, and the `🪻 Prose` row gates on the report, so each finding is cleared in the source, per Clearing a Finding above* |

The most common lint finding is `inlinable-bindings`, which [its page](https://prose.fyi/rules/lint/inlinable-bindings) leaves to the reader, since a binding written once and read once is no defect on its own. A scratch binding is inlined, whereas a binding whose name is doing the teaching (*the `tidal_range` before the threshold, the `offset` before the subtraction*) stays, and where the rule reports it, the finding is cleared as Clearing a Finding above sets out.

### Code the Formatter Moves

The formatter moves code as well as reshaping it, and a move produces a diff that reads as a deliberate restructuring when none was intended.

- A module-level function whose parameter is annotated with a class the same module declares sorts below every function naming none (*measured at Prose 0.11.0, target 3.15*), so changing a signature to take a local record moves the function from its alphabetical position to the end of the function band, although [`alphabetize-siblings`](https://prose.fyi/rules/ordering/alphabetize-siblings) documents that pin only for a non-deferred annotation. The same function without that annotation stays where it sat
- A record's fields are reordered, the ones whose line carries no assignment first and each group alphabetically, while their attribute docstrings stay where they sat, so each field ends up carrying the sentence written for whichever field moved into its place. A record written as `zebra`, `beta = "x"`, `mid`, and `alpha = 1` comes back as `mid`, `zebra`, `alpha`, `beta` with all four docstrings left where they sat (*measured at Prose 0.11.0*). A constraint inlined onto a field sorts with the assigned group because of the `=` alone, even where the field stays required

So a definition in a new position is checked against an annotation change before any intent is read into it. What the field reorder does to a record's published descriptions, and what to do about it, sits under Descriptions Are Written Once below.

## Configured Divergences

| **Key** | **Value** | **Effect** |
|---|---|---|
| `[tool.prose].target-version` | `"3.15"` | The version-gated rewrites (*`modernize-annotations`, `prefer-fstring`, `prune-inert-imports`*) run rather than sit idle |
| `[tool.prose.imports].first-party` | `["drafts", "hooks", "tidemark"]` | An import from the package's own modules, or from the flat packages under `.claude/`, lands in the local-package group beneath the external `from` imports |
| `[tool.prose.rules.align-colons].align-docstring-entries` | `false` | An `Args` entry keeps its `:` flush against the parameter's name, since `docstring_parser`, which cyclopts reads a command's help from, takes everything before the `:` as the name, padding included, per [`align-colons`](https://prose.fyi/rules/alignment/align-colons) |
| `[[tool.prose.overrides]]` on `cut.py`, `prune.py`, and `task_io.py` under `.mise/tasks/gha/` | `target-version = "3.14"` | Those scripts run on the `python3` `ubuntu-26.04` carries, which is 3.14, per `ci.md`, so a form of syntax 3.14 does not read fails `mise lint` at exit code `3` |

Everything else runs at its default, including the 88-character code budget and the 76-character docstring-prose budget. Every key the [configuration reference](https://prose.fyi/reference/configuration) documents is ordinary surface, set with its reason in this table.

---

## Package Layout

The code is a namespace package under `src/tidemark/`, installed into the environment by `uv sync`, and every analysis step is a function inside it rather than a script beside it.

```
src/tidemark/
├── analysis/           What a run computes from what the sources hold
│   ├── geodesy/        The datums CO-OPS names and the distances on the sphere
│   └── pipeline/       The typed config, the Hamilton driver and the Parquet adapters it
│                       registers, and the record of each run
├── site/               What the site and the reports read beside the data
│   ├── citations/      The studies in docs/references.bib and the footnote each one takes
│   ├── docs/           The kinds of file docs:render writes and the tables it builds from
│   │                   the repository's declarations
│   └── identity/       The palette, declared once for the figures and the site alike
├── sources/            What each source serves, how a fetch reaches it, and where it lands
│   ├── credentials/    The login to each service a fetch reads from and the ~/.netrc entry
│   │                   it saves
│   ├── gauges/         Station catalog, gauge series, NOAA stations
│   ├── services/       The request every source sends, the pace each host's refusals set,
│   │                   and the pool every fan-out shares
│   ├── storage/        The data/ directory per source, the manifest each fetch writes, the
│   │                   release a fetch seeds from, and the files a commit ships
│   └── swot/           SWOT product search, download, pass geometry, pixel selection
└── tooling/            How a reader and the repository run the package
    ├── cli/            The cyclopts App and one module per subcommand
    ├── repo/           The checks repo:audit runs and the checkout they read
    └── startup/        The entry point setting how every interpreter of the environment
                        loads its imports
```

- **A group sits at the package root, and nothing else does.** Every module lives inside a subpackage and every subpackage inside a group named for the subject its subpackages read or produce, per `taxonomy.md`, and a concern that would otherwise land beside them takes a subpackage of its own, the way `sources/storage/` holds the `data/` layout every step shares
- **A subpackage keeps each kind of file in a folder of its own.** Its modules sit at its top, whereas a Parquet table lands in `tables/`, a manifest such as `parts.json` in `manifests/`, a license text in `licenses/`, a stylesheet in `styles/`, a drawing in `drawings/`, and a font in `fonts/`, and a read of another commit's file goes through `Shipped` in `tidemark.sources.storage.shipped`, which finds the file by its name wherever that commit keeps it
- **A subpackage is named for its subject.** The modules inside it are named for the role each plays, so the role names recur across subpackages (*`schemas.py`, `loaders.py`*) while the class names inside them do not
- **`schemas.py` holds the typed records a subpackage reads or writes.** Those are the field declarations, the validators, the properties that derive one value from another, and the `from_*` constructor that fetches one, with anything carrying analysis state living in a module beside it
- **A class that does the subject's work sits in a module named for its role.** A check, a rendered output, and the list of what a task writes each live beside `schemas.py` under a name for what they do (*`checks.py` and `workflows.py` in `tidemark.tooling.repo`, `outputs.py` and `inventory.py` in `tidemark.site.docs`*), so `schemas.py` keeps the records the others read and report
- **A file holds one language.** CSS, HTML, JSON, and prose longer than a message a command prints ship as files of their own type in the folder of their kind, reached through `importlib.resources` where the package ships them (*`site/identity/styles/reports.css`, which `Report.stylesheet` reads*). A script longer than one command likewise lives in a task file under `.mise/tasks/` rather than as a string in `.mise/config.toml`, so each file is read, linted, and diffed in its own language
- **`exceptions.py` holds each exception a subpackage raises.** It sits beside the code that raises it, one module per subpackage that raises a custom exception, and no exception there derives from another subpackage's, so `Refused` and `Unsaved` live in `tidemark.sources.credentials.exceptions`, `Unserved` in `tidemark.sources.swot.exceptions`, and `Unphrased` in `tidemark.analysis.pipeline.exceptions`
- **`frames.py` holds the pandera schema for each table the subpackage writes.** It sits beside `schemas.py` rather than inside it, since a frame schema carries no `from_*` constructor and owns a nested `Config`, and keeping them apart also stops pandera's `Field` and `DataFrame` colliding with Pydantic's and polars's
- No empty directory, so each subpackage above lands with its first module
- No `__init__.py`, because Python resolves `tidemark`, each group, and each subpackage as a namespace package, the one exception being a package that must itself be an object at import time, which is why `tooling/cli/__init__.py` exists to hold the `App` the entry point names
- A subpackage per subject holds the steps for that subject, where a function two subjects use lives in the one that owns the data it reads and a function used by exactly one stays private to it
- **A fetch is a task rather than a function's side effect.** The first fetch lands a task under `.mise/tasks/data/` that downloads a granule or a gauge series into `data/`, and a function reads a file that task already produced
- **Imports go at the top.** The formatter groups and aligns them, with the package's own modules in their own group beneath the external ones, and a module imports a sibling by its package path (*`from tidemark.analysis.geodesy import to_navd88`*)
- **An import loads where a line first reads it.** `start` in `tidemark.tooling.startup.imports`, the entry point the wheel installs as `tidemark.start`, sets Python's global mode `all` beside the filter `lazily`, so every import at the top of a module binds its name at once and loads the module once a line reads that name. The one exception is an import that a module of a package `EAGER` names makes, which loads as it runs, since each of those packages raises once its own imports load lazily, per `ci.md` → Lifting the Pins. A module therefore marks no import `lazy` and keeps no `if TYPE_CHECKING:` block, a command imports only the modules it runs, and `tidemark --help` imports none of the analysis stack. An import made for what it does as it runs is an explicit call where that effect is needed, since a lazy import whose name no line reads never loads, so `tidemark.sources.gauges.frames` calls `import_module("pandera.backends.base.builtin_checks")`, the import that registers pandera's built-in checks, and a fetch writing AVISO parts calls `import_module("netCDF4")` on the thread writing them, the one thread netCDF-C turns HDF5's error report off on
- **An import keeps its own name.** An `as` alias earns its place only where the bare name would collide with another import, with a name the module defines, or with a builtin it would shadow (*`from polars import DataFrame as Frame` beside pandera's `DataFrame`, `from tomllib import loads as from_toml` beside `json`'s `loads`*), and a builtin the library would shadow is better left unimported in favor of the library's own method (*`col("seen").len()` rather than polars' `len`*)
- **Tests live under `tests/`.** Their folders mirror the groups and the subpackages, one module landing per subpackage as it gains functions, per `testing.md`
- **No notebook enters the repository.** Prototyping happens in a scratch file under a `mktemp -d` directory, and the answer lands as a function under `src/tidemark/`

---

## The Command Line

The command line runs on cyclopts, and `src/tidemark/tooling/cli/__init__.py` holds the `App` the entry point in `pyproject.toml` points at. Each subcommand is a plain function in its own module under `cli/`, carrying no decorator, and the `App` registers it by calling the decorator as a function (*`app.command(catalog)`*), so a subcommand module imports nothing from the app and stays importable on its own. A command group is registered as an `App` of its own and reached by its name (*`app["fetch"].command(gauges)`*) rather than bound to a module-level name, since loading the submodule `tidemark.tooling.cli.fetch` sets the package's `fetch` attribute to that module

| **Rule** | **Detail** |
|---|---|
| One `App` | `app = App(...)` in `tooling/cli/__init__.py` is the whole interface, and `[project.scripts]` points `tidemark` at `tidemark.tooling.cli:app` |
| An operation is a command | An operation a reader reproduces from the command line is a typed function registered through `app.command`, and a task under `.mise/tasks/` runs `tidemark <verb> <noun>` rather than a bare script path |
| The docstring is the help | cyclopts renders a command's docstring summary and each parameter's description as the help text, the description sitting in the `Args` block or in `Parameter(help=...)` as `.claude/rules/code-comments.md` sets out, so the help follows from the source |
| Names run verb then noun | `tidemark fetch swot`, `tidemark fetch gauges`, with a command group per verb where several nouns share it, per `taxonomy.md` |
| Parameters are typed | Every parameter carries a type hint the app parses from, with a `Path` for a file, a `datetime` parsed from a string for an instant, and `PipelineConfig` for the run settings, which cyclopts renders as one flag per field, so a reader sees the contract in the signature |
| Output takes one look | A command prints through the `Screen` that `screen()` in `tidemark.tooling.cli.screen` opens over the app's two consoles, which `tidemark.site.identity.terminal` draws in the styles `Terminal` declares. A step a reader waits on draws its bar there on an interactive terminal alone, the log lines written meanwhile showing beneath it and printing in order on the error console once it clears, a command opening worker processes opens them through `pool()` in `tidemark.site.identity.logs` so each worker's warnings, log records, and loguru lines show beneath the bar as the command's own do, a notice and a failure each print as one line opening on a status word in the gutter, the failure on the error console beside its fixed remedy, and a command that writes a file closes on a ledger of what it wrote, each count under a named column with no unit word beside it. A pipe, a file, and `TERM=dumb` read plain text and `NO_COLOR` takes the color out of what a terminal reads, since nothing forces color on, and a command writes files only under `data/`, the paths the package ships, and `~/.netrc`, which `tidemark login` writes |

The rejection contract is that any token list the app does not declare exits with status `2`, the status cyclopts gives a usage error, and names the unknown command, which cyclopts enforces and its own suite tests, so `tests/tooling/cli/app.py` does not re-test it.

---

## Objects and Their Derivations

A subpackage's work belongs on its objects, so a module holds class definitions and little else, and a reader looking for where a value comes from finds it on the record that carries the value.

- **A record fetches itself.** Where a record describes one service's response, the request that returns it is a `from_*` classmethod on that record (*`CoopsStation.from_identifier`, `CoopsInventory.from_station`*), so a caller names a station rather than a URL, and construction from raw input never becomes a free `build_x()` function
- **A derivation is a property.** Any value read out of a record's own fields is a property on it rather than a helper beside it, covering a key composed from two fields, a subset of a table, and a unit conversion, so no caller works the same derivation out twice
- **Behavior sits on the record whose data it reads.** A function reading one record's fields becomes a property or a method on it, and a parsed input becomes a record with a `read` or `from_*` constructor. The rule holds for a Python task under `.mise/tasks/` as much as for the package, so a script's `main` or its `__main__` block is left as the entry that builds the record and calls its method (*`Mirror.read().apply()` in `gha/sync/labels.py`, `Draft.declared().maintain()` in `gha/cut.py`*)
- **A class holds data.** A class whose only member is one function stays that function, and a base class never exists only to share a helper, so `text()` in `.claude/hooks/protocol.py` stays the function both payload records call and `checked` in `tidemark.analysis.pipeline.graph` stays the decorator a step applies
- **Module-level work is the thing to avoid.** A value a module would otherwise compute at import time moves onto a field with a `default_factory` or onto a classmethod, and nothing runs until a caller reads it
- **A classmethod earns its place as an alternative constructor** and little else, so a run of them on one class is a sign that the work belongs on a different object, the way reading the ERDDAP belongs on the record that describes an ERDDAP dataset rather than on the catalog that stores it
- **A shared base carries only what genuinely repeats.** Where several records reach their service the same way, the request lives once on a base, and each record either names its own address or inherits one from an intermediate base carrying the address a whole service answers at, naming as well how to read the values out of the response where they do not arrive as plain JSON. A service with its own client library stays outside that base rather than being forced into it
- **Pydantic configuration is a class keyword.** It is written `class Posting(BaseModel, extra="forbid")` rather than as a `model_config` assignment, with `forbid` the default and `ignore` reserved for an external response whose shape is free to grow
- **A class name says which source it came from.** Where two records describe the same kind of thing (*`CoopsStation` beside `UsgsLocation`*), the name carries the service, and two classes share a name only when one is the plural of the other
- A container wrapping a `DataFrame` takes a model wherever the field is annotated with a pandera schema, since `pandera.typing.DataFrame[Schema]` registers a Pydantic core schema and every construction then checks the frame's columns, types, and values with no `arbitrary_types_allowed`, and it takes `InstanceOf[DataFrame]` where no schema describes the frame. A missing column, a column the schema does not name, a column of another type, a broken uniqueness rule, and a value outside a declared range or set each raise `ValidationError`. A schema that coerces loses the first of those, because pandera casts every declared column before it checks the column is there and polars' `ColumnNotFoundError` escapes instead, so a SWOT schema coerces nothing and each step returns the types its schema declares, whereas a gauge schema coerces only the optional columns it fills in and a series' `time`, which the ERDDAP writes to the millisecond

---

## Naming Conventions

| **Element** | **Convention** | **Example** |
|---|---|---|
| Module | `snake_case` | `pass_finder.py` |
| Class | `PascalCase` | `Station` |
| Function | `snake_case` | `interpolate_at` |
| Variable | `snake_case` | `pass_instant` |
| Enum | `PascalCase` | `Datum` |
| Enum member | `SCREAMING_CASE` | `Datum.NAVD88` |
| DataFrame | `df` or specific | `df`, `levels_df` |
| Dataset | Specific | `swath`, `granule` |
| Subcommand | One verb, then its noun | `tidemark fetch swot` |

The judgment calls beyond the casing:

- A function usually has one DataFrame in scope, so `df` is the right name, and several live frames suffix (*`gauge_df`, `reference_df`*)
- An xarray object takes a noun naming what it holds rather than `ds` or `da`, so `swath` for a granule, `heights` for the water surface height variable, and `subset` for the pixels near a gauge
- A numpy array takes a noun naming its contents rather than `arr` or `data`, so `residuals`, `distances_m`, and `pass_times`
- A quantity carries its unit in its name where the unit is not the obvious one (*`radius_m`, `window_minutes`*), and a height carries its reference where two are in play (*`height_ellipsoid`, `height_navd88`*), because a bare `height` is the mistake this project exists to catch
- One-letter names stay in clear math contexts only, where `x` and `y` for axes, `i` for a tight loop index, and `n` for a count are fine
- **Avoid constants as much as possible.** Most numeric thresholds sit inline at the point of use (*`radius_m=500`*) and most run settings are fields of `PipelineConfig`, read as `config.field`, the surviving case being a cross-module single source whose keys carry meaning a literal would lose (*`PALETTE["toronto"]`, `STATIONS["portland"]`*), where a constant earns its place only once two or more modules read it
- **A comment above a constant travels with it,** since [`band-constants`](https://prose.fyi/rules/ordering/band-constants) carries an own-line comment wherever it places the member below it, and the block keeps one `=` alignment across the comment
- **A name is distinct across the repository.** A class, a function, and a module-level name each read as one clear word where one reads clearly and as a compound otherwise, and no two modules define the same top-level name, so the drafts lint names its record `Body` because `gha/cut.py` already defines `Draft`, and each audit check takes a `Check` suffix because `tidemark.site.docs` already defines `Labels` and `Tasks`. A name that a contract outside the module fixes stays as that contract spells it:

   - A CLI subcommand, which cyclopts names from its function
   - An analysis step, a Hamilton node whose function name is the step's name
   - A script's `main`
   - A hook module's `run`, which `hooks.route` calls by name
- **An instance never takes `SCREAMING_CASE`**, so `config = PipelineConfig()` rather than `CFG = PipelineConfig()`, and a `miscased-constants` finding on a lowercase module binding is a question about whether the binding should exist at all

---

## Type Hints

Type hints go on every function in the package, and the `signature-annotations` lint gates the `🪻 Prose` row, so a missing annotation is a finding to fix.

| **Value** | **Annotation** |
|---|---|
| A collection | Built-in generics (*`list[int]`, `dict[str, float]`*) over the `typing` equivalents |
| An array | `np.ndarray`, with a comment naming shape and dtype where it matters |
| A frame | `pl.DataFrame`, with the column schema in the docstring rather than the type, or `StationFrame` and its siblings where a pandera model already declares it |
| A dataset | `xr.Dataset` or `xr.DataArray`, with the variable names and dimensions in the docstring |
| An instant or a duration | The standard library's `datetime` and `timedelta`, which polars reads into a `Datetime` column and hands back out of one |
| A parameter a function only iterates or measures | The `collections.abc` protocol it actually uses (*`Iterable`, `Collection`, `Mapping`*) rather than `list` or `dict`, so a caller may hand it a set, a `dict_items` view, or a generator |
| What a classmethod constructor returns | `Self`, so a subclass inherits the annotation rather than being annotated with the base class |
| A mapping field of a frozen model, or a mapping a `functools.cache` function returns | The built-in `frozendict[K, V]`, so nothing mutates what the record or the cache hands out, except a mapping `yaml.safe_dump` writes, which PyYAML rejects |
| A parameter taking a type expression as its value | `TypeForm[...]` (*`Promises.promised`*), which names a type expression rather than an instance of the type |
| A constraint repeated across fields | One named alias (*`type Meters = Annotated[int, Field(ge=0)]`*), which Pydantic resolves through a PEP 695 alias, so the bound is declared once |
| An object supplied by a dependency | A `Protocol` naming the attributes the code reads, declared where it is consumed, so the real object and a test double satisfy one contract |

The formatter rewrites legacy `Optional` and `Union` into PEP 604 unions, drops a redundant `-> None`, and removes an unused `from __future__ import annotations`, so none of those need policing by hand.

### Choosing a Record Kind

The choice among the record kinds follows what the data is rather than taste, and a record that carries behavior takes a property or a method rather than a helper receiving it as a first argument.

| **Kind** | **Reach for It When** | **Example** |
|---|---|---|
| A Pydantic `BaseModel` | Any record the package or a Python task builds, whether untrusted data crosses a boundary (*a TOML or YAML read, a settings table, a payload from a subprocess*) or the record is assembled in code, since a frozen model behaves as a frozen dataclass does and validates its fields as well | `PipelineConfig`, `Registry`, `Finding`, `Theme` |
| A `TypedDict` | The keys are a wire contract read back from a tool, never constructed by hand, and passed along without any code acting on them, since a row the code acts on becomes a record with that behavior as its methods (*`Entry` in `gha/prune.py`*) | A `gh --json` row passed straight through |
| A `NamedTuple` | The value has to stay a tuple for positional unpacking into a library call, while still naming its parts | A bounding box passed to `earthaccess.search_data` |
| A frozen `dataclass` | The module runs on the standard library alone, or importing Pydantic costs more than the module's own work, and the record takes `kw_only=True` wherever several fields share a type | `Draft` in `gha/cut.py`, which runs on the runner's own `python3`, `Gate` in `gha/summarize.py`, whose only dependency is minijinja, and the hook records |
| A `StrEnum` or `IntEnum` | The values are a closed set, `StrEnum` with `auto()` where the member's lowercase name is the wire value and `IntEnum` where the source publishes numeric codes | A data source directory, a QARTOD flag |

- A Pydantic model expresses a per-field rule as a constraint or a field validator, and a rule reading more than one field as a model validator running after construction, since a field validator cannot see its siblings
- A field holding a library's own type, such as a rich `Console`, a pandera `DataFrameSchema`, or a `threading` `Condition`, takes `InstanceOf[T]`, which Pydantic checks through `isinstance` and keeps as the very object given, so the model needs no `arbitrary_types_allowed`. `model_json_schema()` raises on such a field, so a record whose schema reaches a page gives the field a `WithJsonSchema` as well
- Validation that must report rather than raise runs inside a `try`, through a `TypeAdapter` over the rows alone or through a model's `model_validate` where a model declares the shape the file wraps them in, so a malformed row becomes a finding instead of ending the run

The hook package under `.claude/hooks/` meets the last of those conditions, because Claude Code starts it in a fresh interpreter on every hook event, where importing Pydantic would cost more than the hook's own work. Its records are therefore frozen dataclasses, and the two read at a boundary validate by hand what the hooks rely on, with `Request.parsed` rejecting a payload field of the wrong type and `Advice.parsed` rejecting a key `advice.toml` adds or leaves out.


### Descriptions Are Written Once

A field's description is written on the field and read everywhere else, rather than restated in the prose that documents it, so the page, the JSON Schema, and the error a reader sees all say the same sentence.

- A Pydantic model sets `use_attribute_docstrings=True` and writes each field's description as the docstring beneath it, framed like every other docstring with the quotes on lines of their own and never as a one-liner, which `model_json_schema()` then emits as that field's `description`, so the sentence a reader finds in the source is the sentence the schema carries
- A pandera `DataFrameModel` writes the same sentence as `Field(description=...)`, which `to_schema()` carries on each column beside its dtype
- A description reads as a noun phrase naming what the field holds rather than as a sentence about the field, since it renders in a schema and in a table rather than in prose

The formatter reorders a record's fields and leaves each attribute docstring where it sat, per Code the Formatter Moves above, so a reorder puts every description under the wrong field and `model_json_schema()` then publishes it there while `mise lint` and the suite both stay green. Write the fields in the order the formatter keeps, re-read the class after `mise format` whenever a field is added, and pin a description to its field in a test wherever a record reaches a page, which `tests/site/identity/schemas.py` does for `RampStep`.

The two mechanisms differ in what survives, which is worth knowing before either is relied on. Pydantic reads an attribute docstring out of the source file, so a model defined in a string passed to `python -c` reports no description at all, whereas one in a module reports every description. Pandera keeps a column's description on the object `to_schema()` returns and drops it from the mapping `to_json_schema()` produces, so a reader of the table goes through `to_schema()`.

```python
class Station(BaseModel, use_attribute_docstrings=True):

    station: str
    """
    The key every later step reads a gauge by.
    """
```

---

## Docstrings and Comments

Every comment and docstring rule lives at `.claude/rules/code-comments.md`, and after a change every comment in the file is re-read and either folded into the docstring or deleted if it only restates the code.

---

## Idiomatic Python

| **Construct** | **Reach for It When** | **Skip It When** |
|---|---|---|
| Unpacking in a comprehension | A comprehension or `chain.from_iterable` flattens nested iterables, which `[*holder.files for holder in holding]` writes as one clause | The items are transformed as they are flattened, where a second `for` clause reads better |
| A comprehension | A `for` loop builds a collection | It carries more than two clauses or wraps across lines, where a named loop reads better |
| Method chaining | A polars expression chain stays linear, broken across lines with leading dots | A step would be opaque without a name |
| The walrus | Folding an assignment into a condition removes a redundant line | It obscures intent |
| `match` / `case` | Dispatching on a closed set, such as the vertical reference a height carries | Two or three branches without a closed set, where `if` / `elif` is fine |
| A ternary | Short value selection inside an expression | The branches need re-reading |
| An f-string | Every formatting need, with the format-spec mini-language (*`:.3f`, `:,`*) | Never a string-manipulation workaround |
| `pathlib.Path` | Every path | Never `os.path` |
| A record | A value with named fields (*a `Station` with its id, position, and datum offset*), of the kind Choosing a Record Kind names, frozen where nothing mutates it | A dict whose keys a reader has to remember |
| `functools.cached_property` | A record's derived value reads a file or parses a document, and more than one caller reads it | The value is cheap, where a plain property reads better |

---

## Polars and NumPy

Polars carries no index, so a row is reached by filtering on the column that keys it rather than by a label, and a table's key column is named in the schema like any other.

| **Rule** | **Why** |
|---|---|
| Express a transform as an expression over columns (*`with_columns`, `select`, `filter`, `group_by().agg()`*) rather than walking rows | *`iter_rows` runs the work a row at a time where an expression runs it over the whole column, and a numpy loop runs element by element where a broadcast does not* |
| Hold an instant in a `Datetime("us", "UTC")` column, converting on read with `.str.to_datetime(time_zone="UTC")` or `.dt.convert_time_zone("UTC")` | *A gauge series, a pass instant, and a NOAA station's series arrive in different conventions, and a naive column is where an hour's offset hides* |
| Resample and interpolate through polars (*`group_by_dynamic`, `upsample`, `interpolate_by`*) | *A hand-rolled loop over timestamps reinvents what the library ships* |
| Name the types when reading (*`read_csv(..., schema_overrides={"station_id": String})`, or `infer_schema=False` to read every column as text*), a station id always a string | *A leading zero is part of the id* |
| Assign through `with_columns(when(mask).then(value).otherwise(col(name)).alias(name))` | *An expression rewrites the column as a whole, where polars offers no positional assignment at all* |
| Reach a single cell with `frame.filter(col(key) == value)[name].item()` | *`item()` raises where the filter matched anything other than one row, so a silent first match never passes for a lookup* |
| Compare two tables with `polars.testing.assert_frame_equal` | *It names the column or row that differs, where `equals` returns a bare `False`* |
| Use `np.random.default_rng(seed)` | *The generator API is reproducible per instance and leaves global state alone* |
| Document shapes in a `#` comment for any non-trivial array (*`# (n_pixels, n_passes)`*) | *A reshape's result shape is not evident from the code* |

---

## The Scientific Stack

Verify every call named below against the installed version rather than from memory, because `mise x -- uv run --locked python -c "import xarray, inspect; print(inspect.signature(xarray.open_dataset))"` prints the real signature in one line and raises `AttributeError` on a name that does not exist.

| **Library** | **Reads** | **Conventions** |
|---|---|---|
| xarray | *A SWOT granule, a NetCDF file `xr.open_dataset` reads lazily through the `netcdf4` engine* | Select the variables and dimension slices needed before pulling values into memory, keep the coordinate variables the product ships (*latitude, longitude, time*) beside any height extracted, carry the product's quality flags through the selection, open a grouped product with `group=`. A file that has to decode to exactly the values the product stored is opened with `mask_and_scale=False` and `decode_times=False`, so each value stays the whole number the product wrote beside the scale and the fill value that decode it. A read needing a few of the many variables a file holds goes through `Parts.opened` and `xarray.decode_cf`, because `open_dataset` prepares every variable the file holds before reading any. Every read and write of a NetCDF file holds `Parts.lock`, because netCDF-C is not thread-safe, so work reading or writing many files at once runs on a pool of processes rather than threads, and a file is created only on the thread that imported `netCDF4`, since netCDF-C turns HDF5's error report off on that thread alone |
| polars | *A gauge series, water levels in meters above a datum* | Hold it in a `pl.DataFrame` carrying a UTC `Datetime` column beside the height, with `load_series` returning one shape whatever gauge it read |
| earthaccess | *The granule listing, the files it names, and the Earthdata login* | `earthaccess.login()` reads the environment, then `~/.netrc`, and prompts otherwise, `earthaccess.search_data` takes a collection's short name and version, a granule name pattern, and a bounding box and returns the listing, `earthaccess.download` takes the addresses that listing names and writes each file under a temporary name before renaming it, on as many threads as it is given and trying each file up to three times, and `Auth.get_session` on the login `earthaccess.login` holds builds a session sending its token as a bearer token, which each thread's requests to PO.DAAC's OPeNDAP service go through |
| erddapy | *Gauge series from the NERACOOS ERDDAP* | `erddapy.ERDDAP` takes the server and a protocol, then a dataset id, a variable list, and constraints, and with `parquet` as the response the server returns a typed Parquet file the loader caches as it arrived and reads back with `pl.read_parquet`, since erddapy itself offers `.to_pandas()` and `.to_xarray()` and no polars reader |
| pandera | *The columns, units, and ranges the next step requires of a frame* | A `pandera.polars.DataFrameModel` per derived frame, the class-based form, each column a plain annotated attribute with its unit and reference in the field description, its ranges declared through the check decorators, its strictness and coercion on the inner `Config`, and the columns every frame shares on a base model each step's models subclass. Checked at the step through `tidemark.analysis.pipeline.graph.checked`, which reads the schema off the step's return annotation, so each step names its schema once, and hands Hamilton the schema through `Unflagged`, a stand-in that drops Hamilton's own `inplace` flag before it reaches pandera's polars backend |

Access calls live inside the fetch tasks and the loaders, never inside an analysis function, so a step reads from `data/` and a reader sees every download in the task tree.

### Conventions Every Step Keeps

- A bounding box is a `(west, south, east, north)` tuple in decimal degrees, the order `earthaccess` takes, and a position is `(longitude, latitude)` wherever a pair is passed, matching `always_xy=True`
- Every height is in meters, every distance in meters, and every time in UTC, with the unit in the variable name wherever the surrounding code carries a second unit
- A file read from `data/` is read once per step and the frame passed along, rather than re-read by each function that needs a column

---

## Reproducibility in Code

- A function using randomness takes a seed explicitly and passes it to whatever consumes it, never leaving it to global state
- A function never reads a path a task did not produce, never writes outside `docs/pages/figures/` and the paths **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** names, and never depends on the working directory being anything other than the repository root
- **Never silence warnings or noisy logs one by one.** An enumerated `warnings.filterwarnings(message=...)` list or a loop over `logging` loggers is out, and the cause is addressed by installing the dependency the warning names, passing the argument it needs, or using the tool's documented setting, with a noise source that has no clean fix left as normal framework output

```python
rng     = np.random.default_rng(seed)
sampled = rng.choice(passes, size=n, replace=False)
```

The repository-level rules live at `reproducibility.md`, and the test suite's shape at `testing.md`.

---

## Production-Code Divergences

| **Convention** | **Production Code** | ***Tidemark*** |
|---|---|---|
| Comments | Discouraged, why-only | Rare, and only where the code cannot explain itself |
| Module docstring | Required | Required, naming the task or subcommand that runs it |
| Type hints | Required everywhere | Required everywhere, gated by the `🪻 Prose` row |
| Single-use bindings | Inlined | Often left named, since the name is the teaching |
| Module constants | Standard, `SCREAMING_CASE` | Avoided, and never `SCREAMING_CASE` on an instance |
| Docstring `Args` for trivial functions | Required | Skipped when the type hints carry it |
| Scripts | Common | None, every step being a function and every operation a subcommand |
| Package init files | Present | None, the package and its subpackages being namespace packages |
| Notebooks | Prototyping only | Never committed, per the class |

What holds firm is naming, the idiomatic constructs, vectorization, f-strings, modern union and generic syntax, and every mechanical rule the formatter applies.
