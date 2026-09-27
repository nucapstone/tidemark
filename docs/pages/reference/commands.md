# The Command Line

***Tidemark*** ships one command, `tidemark`, and every stage a reader reproduces runs through one of its subcommands. This page names each subcommand, says what it does, and sets out what each of its options accepts beside the `mise` task that runs it.

## Running a Subcommand

Every subcommand runs through `uv run`, which builds the environment from `uv.lock` before it runs anything, so no separate install step exists:

```bash
uv run tidemark catalog
```

The subcommands that reach a service or clear what a fetch wrote also have a [`mise`](https://mise.jdx.dev) task wrapping each one, which is the form the README and the other pages name, because a task pins the flags the command expects and runs it from the repository root whatever directory you are standing in. [The Task Reference](tasks.md) names each of them.

`--help` and `--version` describe the interface without running any of it.

| **Invocation** | **What It Reports** |
|---|---|
| `uv run tidemark --help` | *Every subcommand, one line each* |
| `uv run tidemark catalog --help` | *One subcommand alone, with each option it takes* |
| `uv run tidemark --version` | *The installed version* |

## Every Subcommand

[Inside the Station Catalog](../sources/stations.md), [The Gauge Records](../sources/series.md#fetching-the-records), [The Satellite Passes](../sources/swot.md#fetching-the-passes), and [The Analysis Graph](../methods/graph.md) each describe what one subcommand reads and writes in full. Each section below is written from the subcommand's own docstring, whose summary and options [`cyclopts`](https://cyclopts.readthedocs.io/), the library the command is built on, also prints as its `--help`, and from the file of the `mise` task that runs it. A reworded option or example therefore reaches this page through `mise run docs:render`.

<!-- tidemark-commands -->

### `tidemark cache`

Lists the file under `.cache/hamilton/` holding each step's kept result, and the steps the most recent run computed.

```console
tidemark cache [OPTIONS]
```

No `mise` task runs it.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `--verbose` | No value | Off | *Print the records the analysis steps write to standard error* |

Name the file holding each step's kept result, beside the steps the most recent run computed:

```bash
uv run tidemark cache
```

### `tidemark catalog`

Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS metadata API, and the Hohonu dashboard.

A rebuild prints every notice it gathered, above a line naming how many stations it wrote. A notice names something the rebuild could not read from the services, such as a gauge's sensor type.

```console
tidemark catalog [OPTIONS]
```

`mise run data:catalog` runs it, passing on whatever follows `--`.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `--check` | No value | Off | *Reads the same services without writing the table, prints every station the live answer adds, drops, or changes, and exits 1 where anything differs* |

Rebuild the table the package ships from the services that publish the gauge metadata:

```bash
mise run data:catalog
```

Read those same services without writing anything, which is what to run before a release:

```bash
mise run data:catalog -- --check
```

### `tidemark cite`

Prints the footnote definition citing each study named by its key in `docs/references.bib`, in the form `.github/CONTRIBUTING.md` → Citing a Study sets out. Each definition sits on one line with a blank line between two of them, ready to paste beneath the text that cites it.

Prints one line for each key no entry in the file holds, and exits 1 without printing any definition, as it does when no key is named.

```console
tidemark cite KEYS...
```

No `mise` task runs it.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `KEYS` | Text, any number of times | Required | *The key of each study to cite, such as `lichtman2025`* |

Print the definition of each of two studies for a pull request or an issue, since a page takes its own from `mise run docs:render`:

```bash
uv run tidemark cite lichtman2025 hay2025
```

### `tidemark clean`

Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, `data/runs/`, which holds the record of each run, and `.gitkeep`, which keeps the directory in git.

```console
tidemark clean
```

`mise run data:clean` runs it, passing on nothing typed after it.

It takes no options.

Empty `data/` of everything but the files the stakeholder shared by hand and the record of each run, which the task asks to confirm first:

```bash
mise run data:clean
```

### `tidemark fetch gauges`

Fetches each gauge's water level series over the span's days from the NERACOOS ERDDAP into `data/gauges/`.

Prints one line for each gauge as its series lands, naming how many readings it fetched or kept from an earlier fetch of the same days. Prints one line for each name the station catalog lists no ERDDAP series under, beside a line naming the gauges it does, and exits 1 without fetching anything.

```console
tidemark fetch gauges --start DATE --end DATE [ARGS...]
```

`mise run data:gauges` runs it with `--end 2026-08-31 --start 2023-01-19`, passing on whatever follows `--`.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `STATIONS` | Text, any number of times | Optional | *The catalog keys of the gauges to fetch, or none for every gauge whose series the NERACOOS ERDDAP publishes* |
| `--start` | A date, as `YYYY-MM-DD` | Required | *The first and the last day to fetch, both whole and in UTC* |
| `--end` | A date, as `YYYY-MM-DD` | Required | *The first and the last day to fetch, both whole and in UTC* |

Fetch every gauge's series over the days the task names:

```bash
mise run data:gauges
```

Name gauges after `--` to fetch those alone:

```bash
mise run data:gauges -- Hohonu_tide_Bath_ME USGS_tide_Saco_ME
```

### `tidemark fetch swot`

Fetches every SWOT pass within reach of a gauge in the station catalog, from the first pass the collection holds to the newest, keeping every variable on the part of each pass within reach and writing one table of their samples beside them.

Downloads each pass `data/swot/` does not hold yet from PO.DAAC's archive, several at once, with the login `tidemark login` saved, or opens that command's prompt where none is saved. The collection, the file each pass is read from, and the reach are the ones the settings name.

Prints how many passes it listed, downloaded, and kept, and how many samples it wrote and where, and exits 1 when:

- Earthdata lists no pass over the box around every gauge's reach
- A pass has to be downloaded, no login is saved, and no terminal is attached to type one at
- Earthdata rejects the saved or the typed login
- A pass fails to download, after the table is written from the rest

```console
tidemark fetch swot [OPTIONS]
```

`mise run data:swot` runs it, passing on whatever follows `--`.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `--threads` | A whole number | Default `24` | *How many passes download at once* |

Fetch every pass within reach of a gauge, beside the table of their samples:

```bash
mise run data:swot
```

Pass `--threads` after `--` to change how many passes download at once:

```bash
mise run data:swot -- --threads 8
```

### `tidemark login`

Logs in to NASA Earthdata, or names the source that already supplies a login.

Reads these sources in order:

- The `EARTHDATA_TOKEN` variable
- The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
- The `urs.earthdata.nasa.gov` entry in `~/.netrc`

Prompts for a username and password when none of those is set, and when Earthdata rejects the `~/.netrc` entry, which the typed login then replaces. Checks what is typed against Earthdata before writing that entry itself.

Prints the account it logged in as beside the day its token expires and how many days remain, and exits 1 when:

- Earthdata rejects the variable pair, which every fetch reads first
- Earthdata rejects the login typed at the prompt
- The password typed cannot be written as a `~/.netrc` line
- `~/.netrc` holds a line the standard library cannot read
- The token has expired, does not decode, or carries no readable expiry
- Nothing answers the prompt
- Earthdata cannot be reached at all

```console
tidemark login [OPTIONS]
```

`mise run data:login` runs it, passing on nothing typed after it.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `--check` | No value | Off | *Reads the same sources without prompting and without writing `~/.netrc`, names the one that supplies the login, and exits 1 when none of them does, when Earthdata rejects the one it found, when the token from `EARTHDATA_TOKEN` has expired, does not decode, or carries no readable expiry, or when Earthdata cannot be reached at all. The `earthdata` check in `mise doctor project` runs this mode* |

Save a NASA Earthdata username and password to `~/.netrc` once, so every later fetch authenticates without a prompt:

```bash
mise run data:login
```

Ask which source already supplies the login, without prompting and without writing anything:

```bash
uv run tidemark login --check
```

### `tidemark run`

Computes every analysis step, or only the steps named on the command line, reusing each result Hamilton has already kept rather than computing it again, and records the settings and the revision of the code that computed it under `data/runs/`, which `mise run data:browse` opens.

Prints one line for each name the graph declares no step for, beside a line naming the steps it does declare, and exits 1 without computing or recording anything, so a mistyped name is reported rather than raising partway through a run.

```console
tidemark run [OPTIONS] [ARGS...]
```

No `mise` task runs it.

| **Option** | **Accepts** | **Left Out** | **Meaning** |
|---|---|---|---|
| `STEPS` | Text, any number of times | Optional | *The names of the steps to compute, or none for every step* |
| `--collection-short-name` | Text | Default `SWOT_L2_LR_SSH_D` | *The Earthdata name of the SWOT data collection every pass is taken from. The default names PO.DAAC's `SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product, Version D`, which holds all four files the mission writes for each pass and lists passes that the collection of each file alone leaves out* |
| `--collection-variant` | One of `basic`, `expert`, `unsmoothed`, `windwave` | Default `expert` | *The file each pass is read from, among the four the collection holds for every pass. The default is the Expert file, which carries every variable the Basic and WindWave files hold beside the terms of each correction applied to it* |
| `--collection-version` | Text | Default `D` | *The version of the collection that Earthdata publishes, which the granule search sends beside the collection's name. PO.DAAC ends each Version D collection's short name with the same letter this setting carries, so moving to a later version changes both this setting and the name above* |
| `--min-coast-distance-m` | A whole number | Default `0` | *The distance in meters from the nearest coast that a SWOT sample has to exceed to be compared against a gauge. The default of zero admits every sample* |
| `--quality-flag` | One of `bad`, `degraded`, `good`, `suspect` | Default `good` | *The quality band a SWOT sample has to fall in to be compared against a gauge, read from the integer of its height's quality flag. The default admits the good samples alone, which the handbook names as the ones a reader would normally use* |
| `--radius-m` | A whole number | Default `5000` | *The distance in meters from a gauge within which a SWOT sample is compared against that gauge. The default is 5,000 meters* |
| `--reach-m` | A whole number | Default `50000` | *The distance in meters from a gauge within which a fetch keeps a SWOT sample, which bounds every radius the comparison can test. The default of 50,000 meters is the radius Vega-Gimenez and colleagues settled on after testing radii out to 100 km, since the smallest differences from the gauges fell between 40 and 60 km* |
| `--reference` | One of `ellipsoid`, `navd88` | Default `navd88` | *The height reference both readings are converted to before they are compared. The default is NAVD 88, the datum the gauge records already use* |
| `--verbose` | No value | Off | *Print the records the analysis steps write to standard error* |

Compute every step the analysis graph declares, reading back each result Hamilton already kept rather than computing it again:

```bash
uv run tidemark run
```

Name a step to compute that step and whatever it reads, and set a flag to change one setting for a single run:

```bash
uv run tidemark run targets --radius-m 50000
```

<!-- /tidemark-commands -->
