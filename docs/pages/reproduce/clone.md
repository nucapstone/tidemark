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

### The Setup Script

The setup script the site serves at `https://tidemark.fyi/start` runs the line above for the shell in use and the clone below, printing each command before it runs it, so on macOS and on Linux, WSL included, one line takes an empty machine to a clone with its tools installed:

```bash
curl -fsSL https://tidemark.fyi/start | sh
```

1. It checks for what a source build of a dev dependency needs and names whatever is missing before it changes anything, meaning the [Xcode Command Line Tools](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools/) on macOS, which `xcode-select --install` installs, and [`build-essential`](https://packages.ubuntu.com/noble/build-essential), `git`, and `curl` on Linux, which it names in the one `sudo apt install -y` line that installs them
2. It installs `mise` through the installer for the shell `$SHELL` names where no `mise` is on the path or at `~/.local/bin/mise`, and keeps a `mise` already installed, which then stops at `mise install` below where it is older than the `min_version` `.mise/config.toml` sets, naming both versions and `mise self-update`
3. It runs the `gh` `.mise/config.toml` pins through `mise x`, before any clone, and logs in through [`gh auth login --git-protocol https --web`](https://cli.github.com/manual/gh_auth_login) where `gh auth status` finds no login, which needs a terminal, so a run with no terminal attached stops and says so
4. It runs [`gh auth setup-git`](https://cli.github.com/manual/gh_auth_setup-git) wherever git's credential helper for `https://github.com` is not that `gh`, so `git` clones the private repository over HTTPS, and a run after the pinned `gh` moves points git at the new one, since the helper names the path of the `gh` that wrote it
5. It checks through [`gh repo view`](https://cli.github.com/manual/gh_repo_view) that the account can read the repository, and where it cannot, stops naming the account and the command that logs in to another
6. It clones the repository to `~/tidemark`, keeps a clone of it already there, and stops where anything else stands at that path, then runs `mise trust` and `mise install` on it as [What the Script Runs](#what-the-script-runs) below sets out
7. It ends on the commands that run the tests and replay the newest release, as **[The Sandbox](sandbox/index.md)** sets out

A second run changes nothing it finds in place. With `sh -s -- --replay <tag>` after the `sh`, the script goes on to run `mise test` and then `mise replay --no-serve <tag>`, the `site:replay` task stopping once it prints whether every check passed and checks that no other process holds port 4173 or 4174, and ends on a line stating whether the replay passed, exiting 1 where it or the tests failed. Where a process holds either port, the replay prints a line such as `Port 4174 is taken by node (PID 4821), so stop it and run the replay again`, which the script shows beside a FAILED chip in place of the Ready block. `mise replay <tag>` without `--no-serve` then serves the release's site at `http://127.0.0.1:4173/` beside its rebuild at `http://127.0.0.1:4174/`.

On a terminal the script prints a row for each step it finishes above a strip of its steps, which it redraws in place with the command running beneath it, and shows a command's own output only where that command fails, the GitHub login's excepted, since its code and prompt print as it runs. Where the replay fails, its row takes a red FAILED chip, and the strip draws the replay's segment and its label in red. Where its output reaches no terminal, `NO_COLOR` is set, or `TERM` is `dumb`, it prints the same rows as plain text, each command and its output between them, and the strip once at the end.

### What the Script Runs

Once the login can read the repository, the script reaches the clone and its tools through three commands, each printed before it runs with `mise` and `~` written out as full paths:

1. `git clone https://github.com/nucapstone/tidemark.git ~/tidemark` clones the repository over HTTPS through the `gh` login, and runs only where nothing stands at `~/tidemark` yet
2. `mise trust ~/tidemark` marks the clone's own configuration as one `mise` may read, which mise 2026.10.9's `mise install` also does on its own, as mise's account of [implicit trust](https://mise.jdx.dev/security.html#implicit-trust) sets out
3. `mise -C ~/tidemark install` takes each pinned tool from the address the lockfile records for the machine's platform, and stops where the lockfile has none, rather than finding the tool some other way

Activation reaches only a shell started after the installer wrote its line, so the clone is used from a new terminal. There, `cd ~/tidemark` enters the clone, so the shell's path gains each tool's folder and `.mise/bin` as the directory changes, and `tidemark` runs `.mise/bin/tidemark`, which builds `.venv` from `uv.lock` through `uv run --exact --locked` on the interpreter `mise` installed, before the command prints its help, so the package needs no install step of its own.

A bare `tidemark` is found only in a shell running [`mise activate`](https://mise.jdx.dev/cli/activate.html), since activation is what puts `.mise/bin` on the path. A shell relying on mise's shims alone or an editor's terminal that `mise` does not activate runs `mise x -- tidemark` instead, which applies the same configuration to that one command.

`uv` is held to the same standard as `mise`, in that it never downloads an interpreter of its own and refuses a `uv.lock` that lags `pyproject.toml`, rather than rewriting it, while `--exact` removes any package the lockfile no longer names. A clone therefore runs on the versions the lockfiles name, or stops with an error that says which file is behind.

A clone's first fetch seeds from the newest release, whose data can span several releases, because a release carries only the tars no earlier release carries and names the release carrying each of the rest in the `packs.json` its tag holds. `git clone` fetches every tag, so the clone reads that record, and `gh` downloads each tar from the release it names. Each of those releases stays reachable, since a published release is never deleted. A clone made with `--no-tags` runs `git fetch --tags` before its first fetch.

### On Windows

*Tidemark* runs on macOS and Linux, and on Windows, it runs in the Linux that [WSL 2](https://learn.microsoft.com/windows/wsl/install) provides, so a Windows machine first sets that Linux up:

1. Open PowerShell as an administrator, run `wsl --install`, and restart, which installs WSL 2 with Ubuntu
2. Open Ubuntu from the Start menu and choose the Linux username and password it asks for on its first launch
3. Inside Ubuntu, run the line under [The Setup Script](#the-setup-script), `curl -fsSL https://tidemark.fyi/start | sh`, which installs `mise`, activates it in bash, and clones the repository, then open a new Ubuntu terminal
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
| `jq` | *`jq` is installed, which `.claude/hooks/hook.sh` reads each hook payload's `cwd` through* | On Ubuntu, WSL included, run `sudo apt install -y jq`, and elsewhere install it through the system's package manager |
| `lockfile` | *`uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and each task script's own lockfile resolve what their manifests declare, and no published advisory names a package version `uv.lock`, a script's lockfile, or `docs/bun.lock` pins, beyond one `AUDIT_IGNORE` lists while no release patches it* | Run `mise run lock:sync` to re-resolve every lockfile against its manifest, or move a package a published advisory names to the version the advisory gives as fixed, deleting the advisory from `AUDIT_IGNORE` where the check names it. Where `gh` holds no login, run `gh auth login`, since the check reads each advisory `AUDIT_IGNORE` lists through `gh api`. Where `uv audit` or `bun audit` could not reach its advisory database, rerun once the network is back |
| `opendap` | *PO.DAAC's OPeNDAP service answers, so a fetch can request the lines of each SWOT pass near the gauges* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `podaac` | *PO.DAAC's archive answers, so a fetch can download the whole of each SWOT pass the OPeNDAP service does not serve* | Check https://podaac.jpl.nasa.gov/ for an outage notice before rerunning the fetch |
| `urs` | *Earthdata Login answers, so a fetch can get the token it needs* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `usgs` | *The USGS Water Data API answers, so a fetch can read each USGS gauge's water levels and a catalog rebuild its monitoring location* | Check https://api.waterdata.usgs.gov/ for an outage before rerunning `mise run data:fetch:gauges` or `mise run data:catalog`, and where a fetch names the hourly limit on requests, rerun once the seconds it names have passed, or save an API key with `mise run data:login:usgs`, which raises that limit |
| `venv` | *`.venv` was built on the interpreter `.mise/config.toml` pins* | Run `mise x -- uv venv --clear` and then `mise x -- uv sync`, which rebuild `.venv` on the interpreter `mise` pins, since `uv sync` alone keeps a `.venv` whose interpreter still meets `requires-python` |
| `workspace` | *The directory holding every worktree carries a `.claude` whose links still reach a worktree, which is what a session started there reads its agents, settings, hooks, and skills from* | Run `mise run workspace:link` from an up-to-date worktree, which links what a session reads from its `.claude/` into that directory |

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
