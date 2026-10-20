# From a Fresh Clone

Reproducing ***Tidemark*** starts from an empty directory and what the repository cannot supply, meaning [`mise`](https://mise.jdx.dev), the tool that installs everything else, and a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account for the satellite data, beside an optional [AVISO+](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html) account for the Level 3 products. This page covers the path from a clone to a machine ready to fetch, in the order a new reader takes it.

## Install the Toolchain

`mise` reads `.mise/config.toml` and installs the Python interpreter, [`uv`](https://docs.astral.sh/uv/), and the [Bun](https://bun.com/) and [Node.js](https://nodejs.org/) this site builds with, each at a pinned version whose download address and checksum `.mise/mise.lock` records. [mise's installer](https://mise.jdx.dev/installing-mise.html) for each shell installs `mise` and appends a line running `mise activate` to that shell's startup file. On macOS, whose default shell is zsh, run:

```bash
curl -fsSL https://mise.run/zsh | sh
```

On Linux, WSL included, whose default shell is bash, run:

```bash
curl -fsSL https://mise.run/bash | sh
```

Where `mise` is already installed, such as through Homebrew, append the activation alone instead, each line reaching only the shell whose startup file it names:

```bash
echo 'eval "$(mise activate zsh)"' >> ~/.zshrc
echo 'eval "$(mise activate bash)"' >> ~/.bashrc
```

Then open a new terminal, since activation reaches only a shell started after the line is written, clone the repository (*which needs access to `nucapstone/tidemark` while the repository is private*), and install the rest:

```bash
git clone https://github.com/nucapstone/tidemark.git
mise trust tidemark
mise -C tidemark install
cd tidemark
tidemark
```

1. `mise trust tidemark` marks the clone's own configuration as one `mise` may read
2. `mise -C tidemark install` takes each pinned tool from the address the lockfile records for the machine's platform, and stops where the lockfile has none, rather than finding the tool some other way
3. `cd tidemark` enters the clone once its tools are in place, so the shell's path gains `uv` and `.mise/bin` as the directory changes, and a block pasted whole runs `tidemark` on its last line
4. `tidemark` runs `.mise/bin/tidemark`, which builds `.venv` from `uv.lock` through `uv run --exact --locked` on the interpreter `mise` installed, before the command prints its help, so no separate install step exists

A bare `tidemark` is found only in a shell running [`mise activate`](https://mise.jdx.dev/cli/activate.html), since activation is what puts `.mise/bin` on the path. A shell relying on mise's shims alone or an editor's terminal that `mise` does not activate runs `mise x -- tidemark` instead, which applies the same configuration to that one command.

`uv` is held to the same standard as `mise`, in that it never downloads an interpreter of its own and refuses a `uv.lock` that lags `pyproject.toml`, rather than rewriting it, while `--exact` removes any package the lockfile no longer names. A clone therefore runs on the versions the lockfiles name, or stops with an error that says which file is behind.

### On Windows

*Tidemark* runs on macOS and Linux, and on Windows, it runs in the Linux that [WSL 2](https://learn.microsoft.com/windows/wsl/install) provides, so a Windows machine first sets that Linux up:

1. Open PowerShell as an administrator, run `wsl --install`, and restart, which installs WSL 2 with Ubuntu
2. Open Ubuntu from the Start menu and choose the Linux username and password it asks for on its first launch
3. Inside Ubuntu, run the Linux line under [Install the Toolchain](#install-the-toolchain), `curl -fsSL https://mise.run/bash | sh`, which installs `mise` and activates it in bash, then open a new Ubuntu terminal
4. Run `sudo apt install -y jq`, which installs the [`jq`](https://jqlang.org/) that the Claude Code hooks read each payload through, since a fresh Ubuntu does not carry it

Every command on this page then runs from Ubuntu, with the clone in the Linux home directory, rather than under `/mnt/c`, since Microsoft [advises keeping files in the WSL file system](https://learn.microsoft.com/windows/wsl/filesystems) when working from a Linux command line. An editor installed on Windows opens the clone through its WSL support, such as VS Code's [WSL extension](https://code.visualstudio.com/docs/remote/wsl), which `code .` starts from inside the clone.

## Check the Machine

`mise doctor project` runs one check for each thing a clone needs beyond the tools and prints whether each passed. The checks only read the machine, so on a fresh clone, the `venv` check fails until the first `tidemark` has built `.venv`, a `.venv` built on another interpreter fails it until the hint's two commands rebuild it, and the `earthdata` check fails until the login below is saved, whereas the `aviso` check passes until an AVISO+ login is set or saved and fails only where AVISO turns that login down. A failing check prints the hint in the last column, which names the command that supplies what is missing or the status page to read when a service is down.

<!-- tidemark-checks -->

| **Check** | **What It Confirms** | **When It Fails** |
|---|---|---|
| `activated` | *`mise` is activated in the shell, which is what puts `.mise/bin` on the path* | On macOS, run `curl -fsSL https://mise.run/zsh \| sh`, and on Linux, WSL included, run `curl -fsSL https://mise.run/bash \| sh`, then open a new terminal, since activation reaches only a shell started after it. Where `mise` came from elsewhere, such as Homebrew, run `echo 'eval "$(mise activate zsh)"' >> ~/.zshrc`, or the bash form with `~/.bashrc`, in place of the installer |
| `aviso` | *An AVISO+ login, where one is saved, opens a SWOT Level 3 file on AVISO's THREDDS server, and a clone saving none passes while the login is optional* | Once the `venv` check passes, run `mise run data:login:aviso` to save the login again, or check that the account lists the SWOT Level 3 products under My products on https://www.aviso.altimetry.fr/en/my-aviso-plus.html |
| `clone` | *The clone carries its full history rather than a shallow copy of it* | Run `git fetch --unshallow origin` to download the rest of the history |
| `coops` | *The host serving NOAA's CO-OPS Data API and metadata API answers, so a fetch can read each NOAA station's water levels and a catalog rebuild its metadata* | Check https://tidesandcurrents.noaa.gov/ for an outage before rerunning `mise run data:fetch:gauges` or `mise run data:catalog` |
| `earthdata` | *A NASA Earthdata login is available and has not expired* | Once the `urs` and `venv` checks pass, run `mise run data:login:earthdata` to save a login to `~/.netrc`, since a failure in either of those checks fails this one as well |
| `erddap` | *The NERACOOS ERDDAP answers, so a fetch can read the low-cost gauges' series* | Check https://data.neracoos.org/erddap/status.html for an outage before rerunning the fetch |
| `hohonu` | *The Hohonu dashboard answers, so a catalog rebuild can read each gauge's sensor type and position* | Check https://dashboard.hohonu.io/ for an outage before rerunning `mise run data:catalog` |
| `jq` | *`jq` is installed, which `.claude/hooks/hook.sh` reads each hook payload's `cwd` through* | On Ubuntu, WSL included, run `sudo apt install -y jq`, and elsewhere install it through the system's package manager |
| `lockfile` | *`uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and each task script's own lockfile resolve what their manifests declare, and no published advisory names a package version `uv.lock`, a script's lockfile, or `docs/bun.lock` pins* | Run `mise run lock:sync` to re-resolve every lockfile against its manifest, or move a package a published advisory names to the version the advisory gives as fixed. Where `uv audit` or `bun audit` could not reach its advisory database, rerun once the network is back |
| `opendap` | *PO.DAAC's OPeNDAP service answers, so a fetch can request the lines of each SWOT pass near the gauges* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `podaac` | *PO.DAAC's archive answers, so a fetch can download the whole of each SWOT pass the OPeNDAP service does not serve* | Check https://podaac.jpl.nasa.gov/ for an outage notice before rerunning the fetch |
| `urs` | *Earthdata Login answers, so a fetch can get the token it needs* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `venv` | *`.venv` was built on the interpreter `.mise/config.toml` pins* | Run `mise x -- uv venv --clear` and then `mise x -- uv sync`, which rebuild `.venv` on the interpreter `mise` pins, since `uv sync` alone keeps a `.venv` whose interpreter still meets `requires-python` |
| `workspace` | *The directory holding every worktree carries a `.claude` whose links still reach a worktree, which is what a session started there reads its agents, settings, hooks, and skills from* | Run `mise run workspace:link` from an up-to-date worktree, which links what a session reads from its `.claude/` into that directory |

<!-- /tidemark-checks -->

The table above is written from the `[doctor.checks]` tables in `.mise/config.toml`, rather than by hand, so a check added there reaches this page through `mise run docs:render`.

## Save the Earthdata Login

Fetching SWOT passes needs a NASA Earthdata login, which [`earthaccess`](https://earthaccess.readthedocs.io/) looks for in three places, in this order:

1. The `EARTHDATA_TOKEN` variable
2. The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
3. The `urs.earthdata.nasa.gov` entry in `~/.netrc`

A token in `EARTHDATA_TOKEN` lasts **60 days** from when [Earthdata Login](https://urs.earthdata.nasa.gov/documentation/for_users/user_token) issues it, whereas a username and password never expire this way, since every login asks Earthdata for a token again.

Everyone working on the project registers their own account, because Earthdata allows two valid tokens at a time and answers a request for another by returning one it already issued, so a team sharing one account would hand the same two tokens back and forth. No workflow holds a login, so no CI row runs a check that needs one.

Any of the three reaches the data, where a login from the `urs.earthdata.nasa.gov` entry and a bearer token alone each read a SWOT granule from `archive.swot.podaac.earthdata.nasa.gov` through one redirect. The `Authorization` header does not survive that redirect and does not need to, since only the first request authorizes. A client sending the token as a bearer token to PO.DAAC's OPeNDAP service at `opendap.earthdata.nasa.gov` need not follow a redirect, and the fetch keeps the cookies the service sets in a session each thread holds, as the OPeNDAP guide to [authenticating with an Earthdata Login token](https://opendap.github.io/documentation/tutorials/ClientAuthenticationWithEDLTokens.html) sets out. Neither accepting a EULA nor authorizing an application, the other consents Earthdata keeps, stands between this login and the SWOT product.

After creating the account, log in once:

```bash
mise run data:login:earthdata
```

When none of the three is set, the task prompts for a username and password. The prompt:

- Opens on a line naming where a free account is registered
- Offers the username the `urs.earthdata.nasa.gov` entry already holds, so a changed password is the one field left to fill
- Refuses an entry holding nothing but whitespace

The task checks what was typed against Earthdata before anything reaches disk, then writes the `urs.earthdata.nasa.gov` entry and creates `~/.urs_cookies` and `~/.dodsrc` wherever either is missing, so every later fetch authenticates without a prompt. The write changes only the lines of that entry, leaving every comment, quoted value, and `default` entry elsewhere in `~/.netrc` as it was, and a new entry goes ahead of a `default` entry, which the file's format places after every `machine` entry. It closes by printing the account it logged in as, the day that login's token expires, and how many days remain, adding what to do for the source the login came from, once a week or less is left, a threshold this project sets rather than Earthdata.

Every way the login can fail ends on one line naming what went wrong, the task that saves a new login, and the page a free account is registered on:

| **What Happened** | **What the Task Does** |
|---|---|
| Earthdata rejects the `urs.earthdata.nasa.gov` entry | *Reports it and prompts, and the typed login replaces that entry* |
| Earthdata rejects the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair | *Names that source and stops, since every fetch reads those variables first and would never reach `~/.netrc`* |
| Earthdata rejects the login typed at the prompt | *Says so and leaves every file as it was* |
| The typed password holds a space or a backslash | *Restores `~/.netrc`, since the entry is written unquoted, which carries neither, and says to set `EARTHDATA_TOKEN` instead* |
| `~/.netrc` holds a line the standard library cannot read | *Names the file and the line it broke on, before asking for anything* |
| The token in `EARTHDATA_TOKEN` has expired, does not decode, or carries no readable expiry | *Names the reason, and offers a new token or unsetting the variable to fall back on `~/.netrc`* |
| No terminal answers the prompt | *Names the two variables that carry a login without one* |
| Earthdata cannot be reached at all | *Names the kind of failure and points at the status page* |

## Save the AVISO+ Login

AVISO publishes the SWOT Level 3 products through its [THREDDS server](https://tds-odatis.aviso.altimetry.fr/thredds/catalog/dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/catalog.html), whose catalog lists every file without a login, whereas each download and each OPeNDAP request takes the username and password of a free [AVISO+ account](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html) through HTTP Basic authentication. `mise run data:fetch:swot l3` is the one command that reads a Level 3 file, and it seeds every Level 3 pass the newest release carries without a login. The login therefore stays optional, needed only for a pass the release lacks, and a clone without it still fetches every Level 2 pass. Each teammate who takes part registers an account of their own, as for Earthdata, adding the SWOT Level 3 products on the **My products** page of [MY AVISO+](https://www.aviso.altimetry.fr/en/my-aviso-plus.html) if an older account lacks them, since a new account holds every product from the start. They then log in once AVISO's emails with the login details arrive, where the username is the account's email address:

```bash
mise run data:login:aviso
```

The task prompts for a username and password, offering the username the `tds-odatis.aviso.altimetry.fr` entry in `~/.netrc` already holds. It asks the server for the first file of the reprocessed Level 3 Expert product with them, since an account holding the SWOT Level 3 products opens its Unsmoothed files the same way, before writing that entry beside the Earthdata entry, leaving every other line of the file as it was. It then reads the entry back through the lookup [`requests`](https://requests.readthedocs.io/) runs on every request that names no login of its own, so a later request reaches each Level 3 file without a prompt. A fetch sends the `TIDEMARK_AVISO_USERNAME` and `TIDEMARK_AVISO_PASSWORD` pair in place of the entry wherever both are set, as the `🌊 Data` workflow sets them from the secrets of its `aviso` environment. `tidemark login aviso --check` asks for the same file with the pair or the saved entry and passes a clone holding neither, which is what the `aviso` check in `mise doctor project` runs.

| **What Happened** | **What the Task Does** |
|---|---|
| AVISO answers the request with a 401 | *Reports the rejection and leaves `~/.netrc` as it was* |
| AVISO answers with another client error | *Names the status and says to check that the account lists the SWOT Level 3 products under **My products*** |
| The typed password holds a space or a backslash | *Restores `~/.netrc`, since the entry is written unquoted, which carries neither, and says to change the password* |
| `~/.netrc` holds a line the standard library cannot read | *Names the file and the line it broke on, before asking for anything* |
| AVISO cannot be reached, or answers with a server error | *Names the kind of failure and points at AVISO's site, since a server error usually means maintenance rather than an account problem* |

## The Data Directory

Each source's files, and the record of each run, sit in their own directory under `data/`, which git ignores, so nothing a fetch writes, the stakeholder shares, or a run records enters the repository.

| **Source** | **Directory** | **How It Arrives** |
|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) and AVISO | `data/swot/` | *`mise run data:fetch:swot`, seeded from the newest weekly release and then from PO.DAAC's OPeNDAP service, every Expert and Unsmoothed pass within reach of a gauge, asking for the Earthdata login once where none is saved, and `mise run data:fetch:swot l3`, seeded from the same release and then from AVISO's THREDDS server, every Level 3 pass, as [The Satellite Passes](../sources/swot.md) sets out* |
| The [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | `data/gauges/` | *`mise run data:fetch:gauges` from the public [ERDDAP](https://data.neracoos.org/erddap/), the water level series of every gauge fetched from it, as [The Gauge Series](../sources/series.md) sets out* |
| The NOAA stations, through [CO-OPS](https://tidesandcurrents.noaa.gov/) | `data/gauges/` | *The same task, seeded from the newest weekly release and then from the CO-OPS Data API, each station's six-minute water levels a month at a time, about 12 minutes for every station's whole record where no release seeds it, as [A NOAA Station's Months](../sources/series.md#a-noaa-station-s-months) sets out* |
| The station catalog | `src/tidemark/gauges/stations.parquet` | *Shipped in the package and rebuilt by `mise run data:catalog` from the services [The Service Records](../reference/records.md) lists, as [Inside the Station Catalog](../sources/stations.md) explains* |
| The pass schedule | `src/tidemark/swot/` | *Shipped in the package and rebuilt by `mise run data:schedule` from the passes `data/swot/` holds, as [The Pass Schedule](../methods/schedule.md) explains* |
| The stakeholder | `data/provided/` | *Requested from the authors and placed by hand, a gauge's series under `data/provided/gauges/`, named for the gauge, in the form [A Series the Stakeholder Provides](../sources/series.md#a-series-the-stakeholder-provides) sets out* |
| The tars a weekly release carries | `data/packs/` | *Written by `mise run data:pack`, one Zstandard tar for the NOAA stations, one for the ERDDAP gauges, and one for each SWOT file, Level 2 and Level 3, each opening on the credits its source asks a copy to carry, a tar past 2 GiB written in numbered pieces, which the `🌊 Data` workflow attaches to the week's draft release* |
| The record of each run | `data/runs/` | *Written by every `tidemark run`, as [The Record of Each Run](../methods/graph.md#the-record-of-each-run) explains* |

- A fetch of every SWOT pass from nothing downloads about 9 GB and holds about 10 GB under `data/` once its tables are written, so the fetch names each product's passes, size, and time and asks before it starts wherever what is missing comes to a gigabyte or more, which `mise run data:fetch:swot l2 l3 --yes` answers ahead of time. It refuses to write where iCloud Drive or another file provider syncs `data/`, as it does inside `~/Documents` or `~/Desktop` on a Mac that syncs them, until `xattr -w com.apple.fileprovider.ignore#P 1 <clone>/data` leaves the data folder out of the sync.
- Each fetch records the request that filled its directory in a `manifest.json` there, so a rerun of the same request fetches only what its directory lacks and what its source has revised since, whereas a changed request empties the directory before the fetch writes.
- Each weekly release carries the data each source held when it was published, so a fetch reads the newest one through `gh` and seeds what `data/` lacks before it asks NOAA or PO.DAAC. A release's tars hold what the fetches write alone, never `data/provided/` or `data/runs/`, and the Level 3 tar holds the parts the fetch cuts from AVISO's product rather than its files as AVISO serves them, as [Fetching the Level 3 Passes](../sources/swot.md#fetching-the-level-3-passes) sets out. `mise run data:fetch:swot l3` seeds those parts without an AVISO+ login, which a clone saves through `mise run data:login:aviso` only to fetch the passes the release lacks. A `gh` holding no login that reads the private repository, which `gh auth login` saves, leaves the fetch naming why it seeded nothing and asking each source for everything.
- `mise run data:catalog -- --check` and `mise run data:schedule -- --check` each report how far a rebuild would differ from what the package ships, without writing anything.
- `mise run data:clean` removes everything under `data/` except `data/provided/` and `data/runs/`, after a confirmation prompt, and `mkdir -p data/provided` creates the stakeholder's directory in a fresh clone.
