# From a Fresh Clone

Reproducing ***Tidemark*** starts from an empty directory and two things the repository cannot supply, which are [`mise`](https://mise.jdx.dev), the tool that installs everything else, and a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account for the satellite data. This page covers the path from a clone to a machine ready to fetch, in the order a new reader takes it.

## Install the Toolchain

`mise` reads `.mise/config.toml` and installs the Python interpreter, [`uv`](https://docs.astral.sh/uv/), and the [Bun](https://bun.com/) and [Node.js](https://nodejs.org/) this site builds with, each at a pinned version whose download address and checksum `.mise/mise.lock` records. After installing `mise` and [activating it in your shell](https://mise.jdx.dev/installing-mise.html), clone the repository (*which needs access to `nucapstone/tidemark` while the repository is private*) and install the rest:

```bash
git clone https://github.com/nucapstone/tidemark.git
cd tidemark
mise trust
mise install
uv run tidemark
```

1. `mise trust` marks the clone's own configuration as one `mise` may read
2. `mise install` takes each pinned tool from the address the lockfile records for the machine's platform, and stops where the lockfile has none rather than finding the tool some other way
3. `uv run tidemark` builds `.venv` from `uv.lock` on the interpreter `mise` installed and then prints the command's help, so no separate install step exists

`uv` is held to the same standard as `mise`, in that it never downloads an interpreter of its own, and it refuses a `uv.lock` that lags `pyproject.toml` rather than rewriting it. A clone therefore runs on the versions the lockfiles name or stops with an error that says which file is behind.

### On Windows

*Tidemark* runs on macOS and Linux, and on Windows it runs in the Linux that [WSL 2](https://learn.microsoft.com/windows/wsl/install) provides, so a Windows machine first sets that Linux up:

1. Open PowerShell as an administrator, run `wsl --install`, and restart, which installs WSL 2 with Ubuntu
2. Open Ubuntu from the Start menu and choose the Linux username and password it asks for on its first launch
3. Inside Ubuntu, install `mise` and activate it in bash through the same instructions linked above

Every command on this page then runs from Ubuntu, with the clone in the Linux home directory rather than under `/mnt/c`, since Microsoft [advises keeping files in the WSL file system](https://learn.microsoft.com/windows/wsl/filesystems) when working from a Linux command line. An editor installed on Windows opens the clone through its WSL support, such as VS Code's [WSL extension](https://code.visualstudio.com/docs/remote/wsl), which `code .` starts from inside the clone.

## Check the Machine

`mise doctor project` runs one check for each thing a clone needs beyond the tools, and prints a pass or a failure for each. The checks only look at the machine and never install or change anything, so on a fresh clone the `venv` check fails until `uv run` has built `.venv`, and the `earthdata` check fails until the login below is saved. When a check fails, `mise` prints the hint in the last column, which names the command that supplies what is missing or the status page to read when a service is down.

<!-- tidemark-checks -->

| **Check** | **What It Confirms** | **When It Fails** |
|---|---|---|
| `clone` | *The clone carries its full history rather than a shallow copy of it* | Run `git fetch --unshallow origin` to download the rest of the history |
| `coops` | *The NOAA CO-OPS Data API answers, so a fetch can read the reference gauge records* | Check https://tidesandcurrents.noaa.gov/ for an outage before rerunning the fetch |
| `earthdata` | *A NASA Earthdata login is available and has not expired* | Once the `urs` and `venv` checks pass, run `mise run data:login` to save a login to `~/.netrc`, since a failure in either of those checks fails this one as well |
| `erddap` | *The NERACOOS ERDDAP answers, so a fetch can read the low-cost gauge records* | Check https://data.neracoos.org/erddap/status.html for an outage before rerunning the fetch |
| `hohonu` | *The Hohonu dashboard answers, so a catalog rebuild can read each gauge's sensor type and position* | Check https://dashboard.hohonu.io/ for an outage before rerunning `mise run data:catalog` |
| `lockfile` | *`uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and each task script's own lockfile resolve what their manifests declare* | Run `mise run lock:sync` to re-resolve every lockfile against its manifest |
| `podaac` | *PO.DAAC's archive answers, so a fetch can download the SWOT passes near the gauges* | Check https://podaac.jpl.nasa.gov/ for an outage notice before rerunning the fetch |
| `urs` | *Earthdata Login answers, so a fetch can get the token it needs* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `venv` | *`.venv` was built on the interpreter `.mise/config.toml` pins* | Run `mise x -- uv sync`, which builds `.venv` on the interpreter `mise` pins |
| `workspace` | *The directory holding every worktree carries a `.claude` whose links still reach a worktree, which is what a session started there reads its agents, settings, hooks, and skills from* | Run `mise run workspace:link` from an up-to-date worktree, which links what a session reads from its `.claude/` into that directory |

<!-- /tidemark-checks -->

The table above is written from the `[doctor.checks]` tables in `.mise/config.toml` rather than by hand, so a check added there reaches this page through `mise run docs:render`.

## Save the Earthdata Login

Fetching SWOT passes needs a NASA Earthdata login, which [`earthaccess`](https://earthaccess.readthedocs.io/) looks for in three places, in this order:

1. The `EARTHDATA_TOKEN` variable
2. The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
3. The `urs.earthdata.nasa.gov` entry in `~/.netrc`

Everyone working on the project registers their own account rather than sharing one, because Earthdata allows two valid tokens at a time and answers a request for one by returning an existing token rather than issuing another, so a single account across a team would hand the same two tokens back and forth. No workflow holds a login either, which is why no CI row runs the checks that need one.

Any of the three reaches the data. A login from the `urs.earthdata.nasa.gov` entry and a bearer token on its own both read a SWOT granule from `archive.swot.podaac.earthdata.nasa.gov`, each through one redirect, and the `Authorization` header does not survive that redirect in either case, because the request that authorizes is the first one and the address it redirects to needs no header. Accepting a EULA and authorizing an application are separate consents Earthdata keeps, and neither stands between this login and this product.

After creating the account, log in once:

```bash
mise run data:login
```

The task prompts for a username and password when none of the three is set. The prompt:

- Opens on a line naming where a free account is registered, so a first-time reader is not asked for a credential they have not created yet
- Offers the username the `urs.earthdata.nasa.gov` entry already holds, so someone whose password alone has changed fills in one field rather than two
- Refuses an entry holding nothing but whitespace, which Earthdata would turn down anyway

What is typed is checked against Earthdata before anything reaches disk, after which the task writes the `urs.earthdata.nasa.gov` entry itself and creates `~/.urs_cookies` and `~/.dodsrc` wherever either is missing, so every later fetch authenticates without a prompt. It then prints the account it logged in as beside the day that login's token expires and how many days remain, closing on what a reader of that source can do once a week or less is left, which is this project's own threshold rather than one Earthdata sets.

Every way the login can fail ends on a single line naming what went wrong, beside the task that saves a new login and the page a free account is registered on, rather than on a stack trace:

| **What Happened** | **What the Task Does** |
|---|---|
| Earthdata rejects the `urs.earthdata.nasa.gov` entry | *Reports it and prompts, and the typed login replaces that entry* |
| Earthdata rejects the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair | *Names that source and stops, since every fetch reads those variables first and would never reach `~/.netrc`* |
| Earthdata rejects the login typed at the prompt | *Says so and leaves every file as it was* |
| The typed password holds a space or a backslash | *Restores `~/.netrc`, since no entry can carry either one, and says to set `EARTHDATA_TOKEN` instead* |
| `~/.netrc` holds a line the standard library cannot read | *Names the file and the line it broke on, before asking for anything* |
| The token in `EARTHDATA_TOKEN` has expired, does not decode, or carries no readable expiry | *Names the reason, and offers a new token or unsetting the variable to fall back on `~/.netrc`* |
| Nothing answers the prompt, which is what happens where no terminal can | *Names the two variables that carry a login without one* |
| Earthdata cannot be reached at all | *Names the kind of failure and points at the status page* |

A token in `EARTHDATA_TOKEN` lasts **60 days** from when [Earthdata Login](https://urs.earthdata.nasa.gov/documentation/for_users/user_token) issues it. A username and password never expire this way, because every login asks Earthdata for a token again, and Earthdata allows two valid tokens at a time.

## The Data Directory

Each source's files, and the record of each run, sit in their own directory under `data/`, which git ignores, so nothing a fetch writes, the stakeholder shares, or a run records enters the repository.

| **Source** | **Directory** | **How It Arrives** |
|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | `data/swot/` | *A fetch, with the login above* |
| The [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | `data/gauges/` | *A fetch from the public [ERDDAP](https://data.neracoos.org/erddap/)* |
| NOAA [CO-OPS](https://tidesandcurrents.noaa.gov/) reference stations | `data/coops/` | *A fetch from the public API* |
| The station catalog | `src/tidemark/gauges/stations.parquet` | *Shipped in the package, as [Inside the Station Catalog](../sources/stations.md) explains* |
| The pass record | `src/tidemark/swot/` | *Shipped in the package, as [The Pass Schedule](../methods/schedule.md) explains* |
| The stakeholder | `data/provided/` | *Requested from the authors and placed by hand* |
| The record of each run | `data/runs/` | *Written by every `tidemark run`, as [The Record of Each Run](../methods/graph.md#the-record-of-each-run) explains* |

- Each fetch records the request that filled its directory in a `manifest.json` there, so a rerun of the same request skips the files already on disk, whereas a changed request empties the directory before the fetch writes.
- `mise run data:clean` removes everything under `data/` except `data/provided/` and `data/runs/`, after a confirmation prompt.
- `mise run data:catalog -- --check` reads the services behind the station catalog and reports how far their live answer has drifted from the committed table without writing anything, and [The Service Records](../reference/records.md) lists what each of those services returns.
- `mise run data:gauges` fetches every gauge's water level series from the NERACOOS ERDDAP into `data/gauges/`, as [The Gauge Records](../sources/series.md) sets out.
- `mise run data:swot` fetches every SWOT pass within reach of a gauge from PO.DAAC's archive into `data/swot/`, and asks for the Earthdata login once where none is saved yet, as [The Satellite Passes](../sources/swot.md) sets out.
- `mise run data:timetable` rebuilds the pass record the package ships from the passes `data/swot/` holds, and under `-- --check` reports each of its tables that a rebuild would read differently without writing anything, as [The Pass Schedule](../methods/schedule.md) sets out.
- A provided file comes from the stakeholder rather than from a public service, so a peer reproducing the work requests it from the authors and places it in `data/provided/`, which `mkdir -p data/provided` creates in a fresh clone. A gauge's record goes in `data/provided/gauges/`, named for the gauge, in the form [A Record the Stakeholder Provides](../sources/series.md#a-record-the-stakeholder-provides) sets out.
