# From a Fresh Clone

Reproducing ***Tidemark*** starts from an empty directory and what the repository cannot supply, meaning [`mise`](https://mise.jdx.dev), the tool that installs everything else, and a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account for the satellite data, beside an optional [AVISO+](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html) account for the Level 3 products. This page covers the path from a clone to a machine ready to fetch, in the order a new reader takes it.

## Install the Toolchain

`mise` reads `.mise/config.toml` and installs every tool it pins, meaning the Python interpreter, [`uv`](https://docs.astral.sh/uv/), the [Bun](https://bun.com/) and [Node.js](https://nodejs.org/) this site builds with, and the [`gh`](https://cli.github.com/), [lychee](https://lychee.cli.rs/), and [zizmor](https://docs.zizmor.sh/) that the [tasks](tasks.md) reaching GitHub, checking the site's links, and auditing the workflows run, each at the version whose download address and checksum `.mise/mise.lock` records. A Mac runs macOS 15 or later, the oldest release [`netCDF4`'s wheels](https://pypi.org/project/netCDF4/#files) install on, since on an older macOS its source build needs the [netCDF-C](https://docs.unidata.ucar.edu/netcdf-c/current/) and [HDF5](https://www.hdfgroup.org/solutions/hdf5/) libraries. [mise's installer](https://mise.jdx.dev/installing-mise.html) for each shell installs `mise` and appends a line running `mise activate` to that shell's startup file. On macOS, whose default shell is zsh, run:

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

### Clone and Install

Once the activation line above is written, open a new terminal, since activation reaches only a shell started after it, then clone the repository (*which needs access to `nucapstone/tidemark` while the repository is private*), and install the rest:

```bash
git clone https://github.com/nucapstone/tidemark.git
mise trust tidemark
mise -C tidemark install
cd tidemark
tidemark
```

1. `mise trust tidemark` marks the clone's own configuration as one `mise` may read, which mise 2026.10.9's `mise install` also does on its own, as mise's account of [implicit trust](https://mise.jdx.dev/security.html#implicit-trust) sets out
2. `mise -C tidemark install` takes each pinned tool from the address the lockfile records for the machine's platform, and stops where the lockfile has none, rather than finding the tool some other way
3. `cd tidemark` enters the clone once its tools are in place, so the shell's path gains each tool's folder and `.mise/bin` as the directory changes, and a block pasted whole runs `tidemark` on its last line
4. `tidemark` runs `.mise/bin/tidemark`, which builds `.venv` from `uv.lock` through `uv run --exact --locked` on the interpreter `mise` installed, before the command prints its help, so the package needs no install step of its own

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

`mise doctor project` runs one check for each thing a clone needs beyond the tools and prints whether each passed. The checks only read the machine, so on a fresh clone, the `venv` check fails until the first `tidemark` has built `.venv`, and the `earthdata` check fails until the login below is saved, whereas the `aviso` check, once `.venv` exists, passes until an AVISO+ login is saved and then fails where AVISO turns that login down or cannot be reached. A failing check prints the hint in the last column, which names the command that supplies what is missing or the status page to read when a service is down.

<!-- tidemark-checks -->

| **Check** | **What It Confirms** | **When It Fails** |
|---|---|---|
| `activated` | *`mise` is activated in the shell, which is what puts `.mise/bin` on the path* | Run `curl -fsSL https://mise.run/zsh \| sh` on macOS or `curl -fsSL https://mise.run/bash \| sh` on Linux, WSL included, then open a new terminal, since activation reaches only a shell started after it. Where `mise` came from elsewhere, such as Homebrew, run `echo 'eval "$(mise activate zsh)"' >> ~/.zshrc`, or the bash form with `~/.bashrc`, instead |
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
| `shipyard:cpuset` | *On Linux and WSL 2, the user's own systemd delegates the `cpuset` and `memory` controllers, so the pod `shipyard:serve` starts can limit both, and a machine without Podman passes* | Write `[Service]` and `Delegate=memory pids cpu cpuset` into `/etc/systemd/system/user@.service.d/delegate.conf` with `sudo`, then log out and back in, as Podman's troubleshooting guide sets out for a rootless container's CPU limits |
| `shipyard:engine` | *On Linux and WSL 2, the distro's Podman engine answers, and `/etc/subuid` and `/etc/subgid` each give the user the range of IDs a rootless container maps, and a machine without Podman passes* | Run `sudo apt install -y podman` for Ubuntu's engine, and where either file lists no range for the user, run `sudo usermod --add-subuids 100000-165535 --add-subgids 100000-165535 "$USER"`, as Podman's rootless tutorial sets out |
| `shipyard:inhibit` | *On Linux and WSL 2, `systemd-inhibit` is installed, which `shipyard:serve` holds the distro awake through while it has a job of its own queued or running, and a machine without Podman passes* | Run `sudo apt install -y systemd`, the Ubuntu package that installs `systemd-inhibit`, as Ubuntu's manual page for the command names it |
| `shipyard:wsl` | *On WSL 2, the distro's `/etc/wsl.conf` turns interop and automount off, so neither a Windows program nor a Windows drive is within reach of the distro a runner's container runs in, and a machine without Podman passes* | Install a distro kept for serving with `wsl.exe --install <Distribution Name>`, an unused Ubuntu name `wsl.exe --list --online` prints, and in it write `[interop]` and `[automount]` into `/etc/wsl.conf` with `sudo`, each holding `enabled = false`, then run `wsl.exe --terminate <Distribution Name>` from Windows and open it again, so the distro the editor connects to keeps both settings on and holds no Podman, which passes `shipyard:wsl` there |
| `urs` | *Earthdata Login answers, so a fetch can get the token it needs* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `usgs` | *The USGS Water Data API answers, so a fetch can read each USGS gauge's water levels and a catalog rebuild its monitoring location* | Check https://api.waterdata.usgs.gov/ for an outage before rerunning `mise run data:fetch:gauges` or `mise run data:catalog`, and where a fetch names the hourly limit on requests, rerun once the seconds it names have passed, or save an API key with `mise run data:login:usgs`, which raises that limit |
| `venv` | *`.venv` was built on the interpreter `.mise/config.toml` pins* | Run `mise x -- uv venv --clear` and then `mise x -- uv sync`, which rebuild `.venv` on the interpreter `mise` pins, since `uv sync` alone keeps a `.venv` whose interpreter still meets `requires-python` |
| `workspace` | *The directory holding every worktree carries a `.claude` whose links still reach a worktree, which is what a session started there reads its agents, settings, hooks, rules, and skills from* | Run `mise run workspace:link` from an up-to-date worktree, which links what a session reads from its `.claude/` into that directory |

<!-- /tidemark-checks -->

The table above is written from the `[doctor.checks]` tables in `.mise/config.toml`, so a check added there reaches this page through [`mise run docs:render`](tasks.md#docs).

## Save the Earthdata Login

Fetching SWOT passes needs a NASA Earthdata login, which [`earthaccess`](https://earthaccess.readthedocs.io/) looks for in three places, in this order:

1. The `EARTHDATA_TOKEN` variable
2. The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
3. The `urs.earthdata.nasa.gov` entry in `~/.netrc`

A token in `EARTHDATA_TOKEN` lasts **60 days** from when [Earthdata Login](https://urs.earthdata.nasa.gov/documentation/for_users/user_token) issues it, whereas a username and password never expire this way, since every login asks Earthdata for a token again.

Everyone working on the project registers their own account, because Earthdata allows two valid tokens at a time and answers a request for another by returning one it already issued, so a team sharing one account would hand the same two tokens back and forth. No workflow holds a login, so no CI row runs a check that needs one. Neither accepting a EULA nor authorizing an application, the other consents Earthdata keeps, stands between a new account and the SWOT product.

After creating the account, log in once:

```bash
mise run data:login:earthdata
```

When none of the three is set, the task prompts for a username and password, offering the username the `urs.earthdata.nasa.gov` entry already holds, so a changed password is the one field left to fill, and refusing an entry holding nothing but whitespace. It checks what was typed against Earthdata before anything reaches disk, then writes that entry, changing no other line of `~/.netrc`, and creates `~/.urs_cookies` and `~/.dodsrc` wherever either is missing, so every later fetch authenticates without a prompt.

A new entry goes ahead of a `default` entry, which the [GNU Inetutils manual's description of the file](https://www.gnu.org/software/inetutils/manual/html_node/The-_002enetrc-file.html) places after every `machine` entry. The task closes by printing the account, the day its token expires, and how many days remain, adding what to do once a week or less is left, a threshold this project sets rather than Earthdata. [`tidemark login earthdata`](commands.md#tidemark-login-earthdata), the subcommand behind the task, lists each way the login can fail.

## Save a USGS Key

The USGS Water Data API answers without a key up to an hourly limit on each address, which one whole fetch of every USGS gauge can spend, whereas a free [API key](https://api.waterdata.usgs.gov/docs/ogcapi/keys/) raises that limit. Its [signup form](https://api.waterdata.usgs.gov/signup/) asks for a first name, a last name, and an email address, beside an optional description of the use and the terms, then shows the key and emails it, usable at once. Each request to the API sends the key in its `X-Api-Key` header, read from the first of these holding one:

1. The `API_USGS_PAT` variable, which USGS's own Python and R clients read, so one `export API_USGS_PAT=...` serves all three
2. The `api.waterdata.usgs.gov` entry in `~/.netrc`

After signing up, log in once:

```bash
mise run data:login:usgs
```

The task prompts for the key without showing it, asks the API for one monitoring location with it, and only then writes that entry. [`tidemark login usgs`](commands.md#tidemark-login-usgs), the subcommand behind the task, lists each way the login can fail.

## Save the AVISO+ Login

AVISO publishes the SWOT Level 3 products through its [THREDDS server](https://tds-odatis.aviso.altimetry.fr/thredds/catalog/dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/catalog.html), whose catalog lists every file without a login, whereas each download and each OPeNDAP request takes the username and password of a free [AVISO+ account](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html). [`mise run data:fetch:swot l3`](../data/swot.md#fetching-level-3-passes) is the one command that fetches a Level 3 file, and it seeds every Level 3 pass the newest release carrying them holds without a login, so the login is optional, needed only for a pass the release lacks, and a clone without it fetches every Level 2 pass. A teammate fetching the Level 3 products registers an account of their own, as for Earthdata. On an older account, add the SWOT Level 3 products on the **My products** page of [MY AVISO+](https://www.aviso.altimetry.fr/en/my-aviso-plus.html), since a new account holds every product from the start. Once AVISO's emails with the login details arrive, log in with the account's email address as the username:

```bash
mise run data:login:aviso
```

The task prompts for a username and password, asks the server for the first file of the reprocessed Level 3 Expert product with them, since an account holding the SWOT Level 3 products opens its Unsmoothed files the same way, and only then writes the `tds-odatis.aviso.altimetry.fr` entry beside the Earthdata entry in `~/.netrc`, which [`requests`](https://requests.readthedocs.io/) reads on every later request, so each Level 3 file arrives without a prompt. The `aviso` check above runs `tidemark login aviso --check`, which asks for the same file with the saved entry and passes a clone holding none, and [`tidemark login aviso`](commands.md#tidemark-login-aviso), the subcommand behind the task, lists each way the login can fail.
