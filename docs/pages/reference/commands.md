# The Command Line

***Tidemark*** ships one command, `tidemark`, and every stage a reader reproduces runs through one of its subcommands. This page names each subcommand, says what it does, and lists what each of its parameters accepts.

## Running a Subcommand

Every subcommand runs through `uv run`, which builds the environment from `uv.lock` before it runs anything, so no separate install step exists:

```bash
uv run tidemark catalog
```

Each subcommand also has a [mise](https://mise.jdx.dev) task wrapping it, which is the form the README and the other pages name, because a task pins the flags the command expects and runs it from the repository root whatever directory you are standing in. [The Task Reference](tasks.md) names all of them.

`--help` and `--version` describe the interface without running any of it.

| **Invocation** | **What It Reports** |
|---|---|
| `uv run tidemark --help` | *Every subcommand, one line each* |
| `uv run tidemark catalog --help` | *One subcommand alone, with each parameter it takes* |
| `uv run tidemark --version` | *The installed version* |

## Every Subcommand

The block below is rendered from the summary and the parameter descriptions in each subcommand's docstring by [cyclopts](https://cyclopts.readthedocs.io/), the library the command is built on, so a reworded parameter reaches this page through `mise run docs:render`.

<!-- tidemark-commands -->

### tidemark

```console
tidemark COMMAND
```

Estimates a coastal tide gauge's sensor elevation by comparing SWOT water surface heights against Maine's tide gauge records.

**Commands**:

* [`catalog`](#tidemark-catalog): Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS metadata API, and the Hohonu dashboard.
* [`clean`](#tidemark-clean): Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, and `.gitkeep`, which keeps the directory in git.
* [`login`](#tidemark-login): Logs in to NASA Earthdata, or names the source that already supplies a login.

#### tidemark catalog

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

#### tidemark clean

```console
tidemark clean
```

Removes every entry under `data/` except `data/provided/`, which holds the stakeholder's files, and `.gitkeep`, which keeps the directory in git.

#### tidemark login

```console
tidemark login [OPTIONS]
```

Logs in to NASA Earthdata, or names the source that already supplies a login.

Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
`EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
`~/.netrc`, and prompts when none of them is set or Earthdata rejects
the login it found, the typed login replacing the `~/.netrc` entry.
Prints the account it logged in as, or the expiry date of a token from
`EARTHDATA_TOKEN`, and exits 1 when that token has expired, carries no
expiry, or does not decode.

**Parameters**:

* `--check`: Reads the same sources without prompting and without writing
    `~/.netrc`, names the one that supplies the login, and exits
    1 when none of them does, when Earthdata rejects the one it
    found, or when the token from `EARTHDATA_TOKEN` has expired,
    carries no expiry, or does not decode. The `earthdata` check
    in `mise doctor project` runs this mode. *[default: False]*

<!-- /tidemark-commands -->

## Worked Examples

cyclopts renders no examples, so each one below is written by hand.

### Rebuilding the Station Catalog

`tidemark catalog` reads the services that publish gauge metadata and writes the table the package ships. Run it through its task, which [Where the Data Comes From](../sources/coverage.md) describes in full:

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

### Removing Fetched Files

`tidemark clean` empties `data/` of everything except the files the stakeholder shared by hand. Its task prompts for confirmation first:

```bash
mise run data:clean
```
