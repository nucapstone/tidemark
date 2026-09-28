# The Command Line

***Tidemark*** ships one command, `tidemark`, and every operation a reader reproduces runs through one of its subcommands. This page names each subcommand, says what it does, and lists what each of its parameters accepts.

## Running a Subcommand

Every subcommand runs through `uv run`, which builds the environment from `uv.lock` before it runs anything, so no separate install step exists:

```bash
uv run tidemark catalog
```

The subcommands that reach a service or clear what a fetch wrote also have a [`mise`](https://mise.jdx.dev) task wrapping each one, which is the form the README and the other pages name, because a task pins the flags the command expects and runs it from the repository root whatever directory you are standing in. [The Task Reference](tasks.md) names each of them, whereas `tidemark cache`, `tidemark cite`, and `tidemark run` take no task and run through `uv run` as above.

`--help` and `--version` describe the interface without running any of it.

| **Invocation** | **What It Reports** |
|---|---|
| `uv run tidemark --help` | *Every subcommand, one line each* |
| `uv run tidemark catalog --help` | *One subcommand alone, with each parameter it takes* |
| `uv run tidemark --version` | *The installed version* |

## Every Subcommand

The region below is rendered from the summary and the parameter descriptions in each subcommand's docstring by [`cyclopts`](https://cyclopts.readthedocs.io/), the library the command is built on, so a reworded parameter reaches this page through `mise run docs:render`.

<!-- tidemark-commands -->

### `tidemark`

```console
tidemark COMMAND
```

Estimates a coastal tide gauge's sensor elevation by comparing SWOT water surface heights against the water levels Maine's tide gauges record.

**Commands**:

* [`cache`](#tidemark-cache): Lists the file under `.cache/hamilton/` holding each step's kept result, and the steps the most recent run computed.
* [`catalog`](#tidemark-catalog): Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS metadata API, and the Hohonu dashboard.
* [`cite`](#tidemark-cite): Prints the footnote definition citing each study named by its key in `docs/references.bib`, in the form `.github/CONTRIBUTING.md` → Citing a Study sets out. Each definition sits on one line with a blank line between two of them, ready to paste beneath the text that cites it.
* [`clean`](#tidemark-clean): Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, `data/runs/`, which holds the record of each run, and `.gitkeep`, which keeps the directory in git.
* [`fetch`](#tidemark-fetch): Fetches what each source publishes into its directory under `data/`.
* [`login`](#tidemark-login): Logs in to NASA Earthdata, or names the source that already supplies a login.
* [`run`](#tidemark-run): Computes every analysis step, or only the steps named on the command line, reusing each result Hamilton has already kept rather than computing it again, and records the settings and the revision of the code that computed it under `data/runs/`, which `mise run data:browse` opens.
* [`schedule`](#tidemark-schedule): Rebuilds the pass schedule the package ships from the passes `tidemark fetch swot` kept, meaning how many passes cover each gauge, when each cycle began, where each gauge sits across every pass that runs within 60 km of it, the ground track of each of those passes, and every look due at each gauge.

#### `tidemark cache`

```console
tidemark cache [OPTIONS]
```

Lists the file under `.cache/hamilton/` holding each step's kept result, and the steps the most recent run computed.

**Parameters**:

* `--verbose`: Print the log lines the analysis steps write to standard error. *[default: False]*

#### `tidemark catalog`

```console
tidemark catalog [OPTIONS]
```

Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS metadata API, and the Hohonu dashboard.

A rebuild prints every notice it gathered, above a line naming how many
stations it wrote. A notice names something the rebuild could not read
from the services, such as a gauge's sensor type.

**Parameters**:

* `--check`: Reads the same services without writing the table, prints
    every station the live answer adds, drops, or changes, and
    exits 1 where anything differs. *[default: False]*

#### `tidemark cite`

```console
tidemark cite KEYS...
```

Prints the footnote definition citing each study named by its key in `docs/references.bib`, in the form `.github/CONTRIBUTING.md` → Citing a Study sets out. Each definition sits on one line with a blank line between two of them, ready to paste beneath the text that cites it.

Prints one line for each key no entry in the file holds, and exits 1
without printing any definition, as it does when no key is named.

**Arguments**:

* `KEYS`: The key of each study to cite, such as `lichtman2025`. **[required]**

#### `tidemark clean`

```console
tidemark clean
```

Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, `data/runs/`, which holds the record of each run, and `.gitkeep`, which keeps the directory in git.

#### `tidemark fetch`

Fetches what each source publishes into its directory under `data/`.

##### `tidemark fetch gauges`

```console
tidemark fetch gauges --start DATE --end DATE [ARGS...]
```

Fetches each gauge's water level series over the span's days from the NERACOOS ERDDAP into `data/gauges/`.

Prints one line for each gauge as its series lands, naming how many
readings it fetched or kept from an earlier fetch of the same days.
Prints one line for each name the station catalog lists no ERDDAP series
under, beside a line naming the gauges it does, and exits 1 without
fetching anything.

**Arguments**:

* `GAUGES`: The catalog keys of the gauges to fetch, or none for every
    gauge whose series the NERACOOS ERDDAP publishes.

**Span**:

The first and the last day to fetch, both whole and in UTC.

* `--start`: **[required]**
* `--end`: **[required]**

##### `tidemark fetch swot`

```console
tidemark fetch swot [OPTIONS]
```

Fetches every SWOT pass within reach of a gauge in the station catalog, from the first pass the collection holds to the newest, keeping every variable on the part of each pass within reach and writing one table of their samples beside them.

Downloads each pass `data/swot/` does not hold yet from PO.DAAC's
archive, several at once, with the login `tidemark login` saved, or
opens that command's prompt where none is saved. The collection, the
file each pass is read from, and the reach are the ones the settings
name.

Prints how many passes it listed, downloaded, and kept, and how many
samples it wrote and where, and exits 1 when:

- Earthdata lists no pass over the box around every gauge's reach
- A pass has to be downloaded, no login is saved, and no terminal is
  attached to type one at
- Earthdata rejects the saved or the typed login
- A pass fails to download, after the table is written from the rest

**Parameters**:

* `--threads`: How many passes download at once. *[default: 24]*

#### `tidemark login`

```console
tidemark login [OPTIONS]
```

Logs in to NASA Earthdata, or names the source that already supplies a login.

Reads these sources in order:

- The `EARTHDATA_TOKEN` variable
- The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
- The `urs.earthdata.nasa.gov` entry in `~/.netrc`

Prompts for a username and password when none of those is set, and
when Earthdata rejects the `~/.netrc` entry, which the typed login then
replaces. Checks what is typed against Earthdata before writing that
entry itself.

Prints the account it logged in as beside the day its token expires and
how many days remain, and exits 1 when:

- Earthdata rejects the variable pair, which every fetch reads first
- Earthdata rejects the login typed at the prompt
- The password typed cannot be written as a `~/.netrc` line
- `~/.netrc` holds a line the standard library cannot read
- The token has expired, does not decode, or carries no readable expiry
- Nothing answers the prompt
- Earthdata cannot be reached at all

**Parameters**:

* `--check`: Reads the same sources without prompting and without writing
    `~/.netrc`, names the one that supplies the login, and exits
    1 when none of them does, when Earthdata rejects the one it
    found, when the token from `EARTHDATA_TOKEN` has expired,
    does not decode, or carries no readable expiry, or when
    Earthdata cannot be reached at all. The `earthdata` check in
    `mise doctor project` runs this mode. *[default: False]*

#### `tidemark run`

```console
tidemark run [OPTIONS] [ARGS...]
```

Computes every analysis step, or only the steps named on the command line, reusing each result Hamilton has already kept rather than computing it again, and records the settings and the revision of the code that computed it under `data/runs/`, which `mise run data:browse` opens.

Prints one line for each name the graph declares no step for, beside a
line naming the steps it does declare, and exits 1 without computing or
recording anything, so a mistyped name is reported rather than raising
partway through a run.

**Arguments**:

* `STEPS`: The names of the steps to compute, or none for every step.

**Parameters**:

* `--collection-short-name`: The Earthdata name of the SWOT data collection every pass is taken
    from. The default names PO.DAAC's `SWOT Level 2 KaRIn Low Rate Sea
    Surface Height Data Product, Version D`, which holds all four files the
    mission writes for each pass and lists passes that the collection of
    each file alone leaves out. *[default: SWOT_L2_LR_SSH_D]*
* `--collection-variant`: The file each pass is read from, among the four the collection holds
    for every pass. The default is the Expert file, which carries every
    variable the Basic and WindWave files hold beside the terms of each
    correction applied to it. *[choices: basic, expert, unsmoothed, windwave]* *[default: expert]*
* `--collection-version`: The version of the collection that Earthdata publishes, which the granule
    search sends beside the collection's name. PO.DAAC ends each Version D
    collection's short name with the same letter this setting carries, so
    moving to a later version changes both this setting and the name above. *[default: D]*
* `--min-coast-distance-m`: The distance in meters from the nearest coast that a SWOT sample has to
    exceed to be compared against a gauge. The default of zero admits every
    sample. *[default: 0]*
* `--quality-flag`: The quality band a SWOT sample has to fall in to be compared against a
    gauge, read from the integer of its height's quality flag. The default
    admits the good samples alone, which the handbook names as the ones a
    reader would normally use. *[choices: bad, degraded, good, suspect]* *[default: good]*
* `--radius-m`: The distance in meters from a gauge within which a SWOT sample is compared
    against that gauge. The default is 5,000 meters. *[default: 5000]*
* `--reach-m`: The distance in meters from a gauge within which a fetch keeps a SWOT
    sample, which bounds every radius the comparison can test. The default
    of 50,000 meters is the radius Vega-Gimenez and colleagues settled on
    after testing radii out to 100 km, since the smallest differences from
    the gauges fell between 40 and 60 km. *[default: 50000]*
* `--reference`: The height reference both readings are converted to before they are
    compared. The default is NAVD 88, the datum the gauge series already
    use. *[choices: ellipsoid, navd88]* *[default: navd88]*
* `--verbose`: Print the log lines the analysis steps write to standard error. *[default: False]*

#### `tidemark schedule`

```console
tidemark schedule [OPTIONS]
```

Rebuilds the pass schedule the package ships from the passes `tidemark fetch swot` kept, meaning how many passes cover each gauge, when each cycle began, where each gauge sits across every pass that runs within 60 km of it, the ground track of each of those passes, and every look due at each gauge.

A rebuild prints a line naming how many looks were due and how many
of them the fetched passes hold. Where the fetch has kept no pass, it
prints a line saying so and exits 1 without writing anything.

**Parameters**:

* `--check`: Computes the schedule without writing it, prints one line
    for each table the rebuild reads differently from the one the
    package ships, and exits 1 where anything differs. *[default: False]*
* `--verbose`: Print the log lines the analysis steps write to standard error. *[default: False]*

<!-- /tidemark-commands -->

## Worked Examples

cyclopts renders no examples, so each one below is written by hand.

### Rebuilding the Station Catalog

`tidemark catalog` reads the services that publish gauge metadata and writes the table the package ships. Run it through its task, which [Inside the Station Catalog](../sources/stations.md) describes in full:

```bash
mise run data:catalog
```

Read those same services without writing anything, which is what to run before a release:

```bash
mise run data:catalog -- --check
```

### Saving an Earthdata Login

`tidemark login` saves a NASA Earthdata username and password to `~/.netrc` once, so every later fetch authenticates without a prompt:

```bash
mise run data:login
```

Ask which source already supplies the login, without prompting and without writing anything:

```bash
uv run tidemark login --check
```

### Fetching the Gauge Series

`tidemark fetch` groups the commands that fetch a source into `data/`, and `tidemark fetch gauges` fetches each gauge's water level series from the NERACOOS ERDDAP into `data/gauges/`. Run it through its task, which [The Gauge Series](../sources/series.md#fetching-the-series) describes in full:

```bash
mise run data:fetch:gauges
```

Naming gauges after `--` fetches those alone:

```bash
mise run data:fetch:gauges -- Hohonu_tide_Bath_ME USGS_tide_Saco_ME
```

### Fetching the SWOT Passes

`tidemark fetch swot` fetches every SWOT pass within reach of a gauge from PO.DAAC's archive into `data/swot/`, beside the table of their samples. Run it through its task, which [The Satellite Passes](../sources/swot.md#fetching-the-passes) describes in full:

```bash
mise run data:fetch:swot
```

Passing `--threads` after `--` changes how many passes download at once:

```bash
mise run data:fetch:swot -- --threads 8
```

### Computing the Analysis Steps

`tidemark run` computes every step the analysis graph declares, reading back each result Hamilton already kept rather than computing it again:

```bash
uv run tidemark run
```

Naming a step computes that step and whatever it reads, and a flag changes one setting for a single run. [The Analysis Graph](../methods/graph.md) sets out what a rerun repeats and where each setting is written down:

```bash
uv run tidemark run targets --radius-m 50000
```

### Rebuilding the Pass Schedule

`tidemark schedule` computes the pass schedule's tables from the passes `tidemark fetch swot` kept and writes them into the package, where [The Pass Schedule](../methods/schedule.md) draws them. Run it through its task once a fetch has added passes:

```bash
mise run data:schedule
```

Compute the same tables without writing anything, which exits 1 where the schedule the package ships no longer matches the fetched passes:

```bash
mise run data:schedule -- --check
```

### Reading the Kept Results

`tidemark cache` names the file under `.cache/hamilton/` holding each step's kept result, beside the steps the most recent run computed:

```bash
uv run tidemark cache
```

### Printing a Citation

`tidemark cite` prints the footnote definition of each study named by its key in `docs/references.bib`, for pasting beneath the text that cites it in an issue, a pull request, or a comment, whereas a page takes its definitions from `mise run docs:render`. Naming several keys prints one definition for each, with a blank line between them:

```bash
uv run tidemark cite lichtman2025 hay2025
```

### Removing Fetched Files

`tidemark clean` empties `data/` of everything except the files the stakeholder shared by hand. Its task prompts for confirmation first:

```bash
mise run data:clean
```
