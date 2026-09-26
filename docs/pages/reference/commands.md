# The Command Line

***Tidemark*** ships one command, `tidemark`, and every stage a reader reproduces runs through one of its subcommands. This page names each subcommand, says what it does, and lists what each of its parameters accepts.

## Running a Subcommand

Every subcommand runs through `uv run`, which builds the environment from `uv.lock` before it runs anything, so no separate install step exists:

```bash
uv run tidemark catalog
```

The subcommands that reach a service or clear what a fetch wrote also have a [`mise`](https://mise.jdx.dev) task wrapping each one, which is the form the README and the other pages name, because a task pins the flags the command expects and runs it from the repository root whatever directory you are standing in. [The Task Reference](tasks.md) names each of them, whereas `tidemark cache` and `tidemark run` take no task and run through `uv run` as above.

`--help` and `--version` describe the interface without running any of it.

| **Invocation** | **What It Reports** |
|---|---|
| `uv run tidemark --help` | *Every subcommand, one line each* |
| `uv run tidemark catalog --help` | *One subcommand alone, with each parameter it takes* |
| `uv run tidemark --version` | *The installed version* |

## Every Subcommand

The block below is rendered from the summary and the parameter descriptions in each subcommand's docstring by [`cyclopts`](https://cyclopts.readthedocs.io/), the library the command is built on, so a reworded parameter reaches this page through `mise run docs:render`.

<!-- tidemark-commands -->

### `tidemark`

```console
tidemark COMMAND
```

Estimates a coastal tide gauge's sensor elevation by comparing SWOT water surface heights against Maine's tide gauge records.

**Commands**:

* [`cache`](#tidemark-cache): Lists the file under `.cache/hamilton/` holding each step's kept result, and the steps the most recent run computed.
* [`catalog`](#tidemark-catalog): Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS metadata API, and the Hohonu dashboard.
* [`clean`](#tidemark-clean): Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, `data/runs/`, which holds the record of each run, and `.gitkeep`, which keeps the directory in git.
* [`fetch`](#tidemark-fetch): Fetches each source's records into its directory under `data/`.
* [`login`](#tidemark-login): Logs in to NASA Earthdata, or names the source that already supplies a login.
* [`run`](#tidemark-run): Computes every analysis step, or only the steps named on the command line, reusing each result Hamilton has already kept rather than computing it again, and records the settings and the revision of the code that computed it under `data/runs/`, which `mise run data:browse` opens.

#### `tidemark cache`

```console
tidemark cache [OPTIONS]
```

Lists the file under `.cache/hamilton/` holding each step's kept result, and the steps the most recent run computed.

**Parameters**:

* `--verbose`: Print the records the analysis steps write to standard error. *[default: False]*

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

#### `tidemark clean`

```console
tidemark clean
```

Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, `data/runs/`, which holds the record of each run, and `.gitkeep`, which keeps the directory in git.

#### `tidemark fetch`

Fetches each source's records into its directory under `data/`.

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

* `STATIONS`: The catalog keys of the gauges to fetch, or none for every
    gauge whose series the NERACOOS ERDDAP publishes.

**Span**:

The first and the last day to fetch, both whole and in UTC.

* `--start`: **[required]**
* `--end`: **[required]**

##### `tidemark fetch swot`

```console
tidemark fetch swot --start DATE --end DATE
```

Fetches every SWOT pass over the search box during the span's days, each cut to the box and to the variables the samples table reads, and writes one table of their samples beside them.

Lists the passes through NASA Earthdata, and downloads each one the
span's directory under `data/swot/` does not hold yet through the L2
Cloud Subsetter Harmony runs at PO.DAAC, logging in with the login
`tidemark login` saved. The collection and the box are the ones the
settings name.

Prints how many passes it listed, downloaded, and found already present,
beside how many samples it wrote and where, and exits 1 when:

- Earthdata lists no pass over the box during the span
- A pass has to be downloaded and no login is saved
- Earthdata rejects the saved login
- Harmony returns no subset for any pass

**Span**:

The first and the last day to fetch, both whole and in UTC.

* `--start`: **[required]**
* `--end`: **[required]**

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

* `--bounding-box.west`: The box the SWOT search covers, in decimal degrees, which by default
    spans the Maine coast from Eastport to Wells.
* `--bounding-box.south`: The box the SWOT search covers, in decimal degrees, which by default
    spans the Maine coast from Eastport to Wells.
* `--bounding-box.east`: The box the SWOT search covers, in decimal degrees, which by default
    spans the Maine coast from Eastport to Wells.
* `--bounding-box.north`: The box the SWOT search covers, in decimal degrees, which by default
    spans the Maine coast from Eastport to Wells.
* `--collection-short-name`: The Earthdata name of the SWOT data collection every granule is taken
    from. The default names PO.DAAC's `SWOT Level 2 KaRIn Low Rate Sea
    Surface Height Data Product - Expert, Version D`, which carries every
    variable the mission publishes for a pass beside the corrections
    applied to it. *[default: SWOT_L2_LR_SSH_EXPERT_D]*
* `--collection-version`: The version of the collection that Earthdata publishes, which the granule
    search sends beside the collection's name. PO.DAAC ends each Version D
    collection's short name with the same letter this setting carries, so
    moving to a later version changes both this setting and the name above. *[default: D]*
* `--min-coast-distance-m`: The distance in meters from the nearest coast that a SWOT sample has to
    exceed to be compared against a gauge. The default of zero admits every
    sample. *[default: 0]*
* `--quality-flag`: The quality a SWOT sample has to carry to be compared against a gauge,
    named as the SWOT product's own quality flag names it. The default
    admits the good samples alone, which the handbook names as the ones a
    reader would normally use. *[choices: bad, degraded, good, suspect]* *[default: good]*
* `--radius-m`: The distance in meters from a gauge within which a SWOT sample is compared
    against that gauge. The default is 5,000 meters. *[default: 5000]*
* `--reference`: The height reference both readings are converted to before they are
    compared. The default is NAVD 88, the datum the gauge records already
    use. *[choices: ellipsoid, navd88]* *[default: navd88]*
* `--verbose`: Print the records the analysis steps write to standard error. *[default: False]*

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

`tidemark fetch` groups the commands that fetch a source into `data/`, and `tidemark fetch gauges` fetches each gauge's water level series from the NERACOOS ERDDAP into `data/gauges/`. Run it through its task, which [The Gauge Records](../sources/series.md#fetching-the-records) describes in full:

```bash
mise run data:gauges
```

Naming gauges after `--` fetches those alone:

```bash
mise run data:gauges -- Hohonu_tide_Bath_ME USGS_tide_Saco_ME
```

### Fetching the SWOT Passes

`tidemark fetch swot` lists every SWOT pass over the box the settings name during a span of days, downloads the part of each pass inside that box through the subsetter NASA's Harmony service runs, and writes the table of their samples beside the passes under `data/swot/`. Run it through its task, which fetches the most recent year of passes:

```bash
mise run data:swot
```

Name a span of your own to fetch other days, which fill a directory of their own beside it:

```bash
uv run tidemark fetch swot --start 2025-03-04 --end 2025-03-06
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

### Reading the Kept Results

`tidemark cache` names the file under `.cache/hamilton/` holding each step's kept result, beside the steps the most recent run computed:

```bash
uv run tidemark cache
```

### Removing Fetched Files

`tidemark clean` empties `data/` of everything except the files the stakeholder shared by hand. Its task prompts for confirmation first:

```bash
mise run data:clean
```
