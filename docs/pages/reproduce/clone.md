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

Each version in the table below is written from `[tools]` in `.mise/config.toml` beside a hand-written note, so a lift moving a pin updates this table through [`mise run docs:render`](tasks.md#docs).

<!-- tidemark-pins -->

| **Pin** | **Value** | **Note** |
|---|---|---|
| `agent-browser` | `0.45.1` | The browser driver for the site's accessibility and layout checks |
| `aqua:jqlang/jq` | `1.8.2` | The JSON reader `lock:check` and its tests start |
| `aqua:lycheeverse/lychee` | `0.24.2` | The link checker `site:linkcheck` runs over the built site |
| `aqua:oras-project/oras` | `1.5.0` | The OCI registry client that pushes pre-assembled data snapshots to GHCR |
| `aqua:suzuki-shunsuke/pinact` | `5.0.2` | The Action pinner `lock:lift` moves each pinned commit and its version comment |
| `bun` | `1.5.0` | The site's package manager and script runner, whose installs run no package's install script |
| `gh` | `2.108.0` | The GitHub CLI the `gha` tasks and `lock:lift` call, from a laptop and in the jobs running `gha:cut` and `gha:prune` |
| `hk` | `2.19.0` | The Git hook runner on Linux and Apple silicon Macs |
| `node` | `26.15.1` | The runtime VitePress, Vitest, and the site's other tools start on, pinned because each launcher under `node_modules/.bin` names `node` and Vitest needs 22.12 or newer |
| `python` | `3.15.3` | The one interpreter, which uv uses because `[tool.uv]` in `pyproject.toml` sets `python-preference` to `only-system` and `python-downloads` to `never` |
| `ripgrep` | `16.0.0` | The search tool that finds task scripts with dependencies and Vue components in the site |
| `taplo` | `0.10.0` | The TOML validator `repo:style` runs |
| `uv` | `0.14.0` | Environment, lockfile, and script runner, which `required-version` in `[tool.uv]` holds every machine to |
| `zizmor` | `1.33.1` | The workflow auditor `gha:lint` runs over `.github/` |

<!-- /tidemark-pins -->

### The Setup Script

The setup script the site serves at `https://tidemark.fyi/start` takes an empty machine on macOS or on Linux, WSL included, to a clone with its tools installed, through one line:

```bash
curl -fsSL https://tidemark.fyi/start | sh
```

1. It downloads two files the site serves beside it into a temporary folder, meaning `https://tidemark.fyi/mise`, the installer generated with [`mise generate install-script`](https://mise.jdx.dev/cli/generate/install-script.html) for `min_version` in `.mise/config.toml`, with each build's checksum intact and the delays between GitHub retries removed, and `https://tidemark.fyi/bootstrap.toml`, the configuration the rest of the run reads
2. It runs the installer under `bash`, which installs that `mise` at `~/.local/bin/mise` where none is there or the one there is older, keeps one of that version or newer, since `min_version` is the oldest the configuration accepts, and prints the version it leaves there
3. It hands every later step to [`mise bootstrap`](https://mise.jdx.dev/bootstrap.html) on that configuration, which reads and writes none of the reader's own `mise` configuration, as [The Bootstrap Steps](#the-bootstrap-steps) below sets out
4. It ends on a line naming `cd ~/tidemark && mise test`, run in a new terminal, a run that takes about 6m 23s on 10 workers on a fresh Mac

A failing step stops the script, which exits nonzero after one line naming it, `tidemark: download failed`, `tidemark: mise failed`, or `tidemark: setup failed`, above the output of the command that failed, while a setup stopped with Ctrl-C exits 130 with no such line. No step builds C, installs a system package, or runs as root. A second run changes nothing it finds in place, beyond fast-forwarding the clone. With `sh -s -- --replay <tag>` after the `sh`, the setup goes on to run `tidemark replay <tag>` once the tools are installed, which serves the release's site at `http://127.0.0.1:4173/` beside its rebuild at `http://127.0.0.1:4174/` until stopped, and exits 75 where another process holds either port.

### The Bootstrap Steps

`mise bootstrap` runs four parts of the configuration in turn:

1. On a Mac, it checks for the [Xcode Command Line Tools](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools/), which `git` needs there, and stops naming `xcode-select --install` where they are missing. It then runs the `gh` `.mise/config.toml` pins through `mise x`, logging in through [`gh auth login --web --git-protocol https`](https://cli.github.com/manual/gh_auth_login) where `gh auth status` finds no login, and runs [`gh auth setup-git`](https://cli.github.com/manual/gh_auth_setup-git) every time, so `git` reaches the private repository over HTTPS through that login
2. It clones `https://github.com/nucapstone/tidemark.git` to `~/tidemark`, or fast-forwards the branch a clone already there holds, leaving a clone holding changes of its own or a detached checkout as it stands. A clone on a branch with no copy on GitHub stops the setup, since the fast-forward pulls that branch from GitHub, so such a clone checks out a branch GitHub holds first
3. It writes `mise activate` into `~/.zshrc` and `~/.bashrc`, and a line putting `~/.local/bin` on the path into `~/.zshenv` and at the head of `~/.bashrc`, so a new terminal finds `mise`
4. It runs `mise trust ~/tidemark`, which marks the clone's own configuration as one `mise` may read, and `mise -C ~/tidemark run --output summary setup`, whose `mise install` takes each pinned tool from the address the lockfile records for the machine's platform, stopping where the lockfile has none, and whose `site:install` installs the site's packages, printing one line once the setup passes, or all of a failed task's output

Activation reaches only a shell started after the setup script wrote it, so the clone is used from a new terminal. There, `cd ~/tidemark` enters the clone, so the shell's path gains each tool's folder and `.mise/bin` as the directory changes, and `tidemark` runs `.mise/bin/tidemark`, which builds `.venv` from `uv.lock` through `uv run --exact --locked` on the interpreter `mise` installed, before the command prints its help, so the package needs no install step of its own.

A bare `tidemark` is found only in a shell running [`mise activate`](https://mise.jdx.dev/cli/activate.html), since activation is what puts `.mise/bin` on the path. A shell relying on mise's shims alone or an editor's terminal that `mise` does not activate runs `mise x -- tidemark` instead, which applies the same configuration to that one command.

`uv` is held to the same standard as `mise`, in that it never downloads an interpreter of its own and refuses a `uv.lock` that lags `pyproject.toml`, rather than rewriting it, while `--exact` removes any package the lockfile no longer names. A clone therefore runs on the versions the lockfiles name, or stops with an error that says which file is behind.

The first fetch reads the OCI manifest pinned by the checkout's `data.toml` from the shared cache or from GitHub Container Registry. While `ghcr.io/nucapstone/tidemark-data` is private, team and classroom members can authenticate once with `gh auth refresh -h github.com -s read:packages`. Once the package is public, pulls work anonymously without any configuration.

The fetch verifies the digest of the manifest and the size and digest of each layer before unpacking it. Fetch tags with `git fetch --tags` when replaying older releases in a clone made with `--no-tags`.

### On Windows

*Tidemark* runs on macOS and Linux, and on Windows, it runs in the Linux that [WSL 2](https://learn.microsoft.com/windows/wsl/install) provides, so a Windows machine first sets that Linux up:

1. Open PowerShell as an administrator, run `wsl --install`, and restart, which installs WSL 2 with Ubuntu
2. Open Ubuntu from the Start menu and choose the Linux username and password it asks for on its first launch
3. Inside Ubuntu, run the line under [The Setup Script](#the-setup-script), `curl -fsSL https://tidemark.fyi/start | sh`, which installs `mise`, activates it in bash, and clones the repository, then open a new Ubuntu terminal
4. Run `sudo apt install -y jq`, which installs the [`jq`](https://jqlang.org/) that reads the site's manifests, the advisories `mise audit` reports, and the dry run of `mise lock` for `lock:check`, since a fresh Ubuntu does not carry it

Every command on this page then runs from Ubuntu, with the clone in the Linux home directory, rather than under `/mnt/c`, since Microsoft [advises keeping files in the WSL file system](https://learn.microsoft.com/windows/wsl/filesystems) when working from a Linux command line. An editor installed on Windows opens the clone through its WSL support, such as VS Code's [WSL extension](https://code.visualstudio.com/docs/remote/wsl), which `code .` starts from inside the clone.

## Check the Machine

`mise doctor project` runs one check for each thing a clone needs beyond the tools and prints whether each passed. The checks only read the machine, so on a fresh clone, the `venv` check fails until the first `tidemark` has built `.venv`, and the `earthdata` check fails until the login below is saved, whereas the `aviso` check, once `.venv` exists, passes until an AVISO+ login is saved and then fails where AVISO turns that login down or cannot be reached. A failing check prints the hint in the last column, which names the command that supplies what is missing or the status page to read when a service is down.

<!-- tidemark-checks -->

| **Check** | **What It Confirms** | **When It Fails** |
|---|---|---|
| `activated` | *`mise` is activated in the shell, which is what puts `.mise/bin` on the path* | Run `curl -fsSL https://mise.run/zsh \| sh` on macOS or `curl -fsSL https://mise.run/bash \| sh` on Linux, WSL included, then open a new terminal, since activation reaches only a shell started after it. Where `mise` came from elsewhere, such as Homebrew, run `echo 'eval "$(mise activate zsh)"' >> ~/.zshrc`, or the bash form with `~/.bashrc`, instead |
| `aviso` | *An AVISO+ login, where one is saved, opens a SWOT Level 3 file on AVISO's THREDDS server, and a clone saving none passes while the login is optional* | Run `mise run data:login:aviso` to save the login again, or check that the account lists the SWOT Level 3 products under My products on https://www.aviso.altimetry.fr/en/my-aviso-plus.html |
| `clone` | *The clone carries its full history rather than a shallow copy of it* | Run `git fetch --unshallow origin` to download the rest of the history |
| `coops` | *The host serving NOAA's CO-OPS Data API and metadata API answers, so a fetch can read each NOAA station's water levels and a catalog rebuild its metadata* | Check https://tidesandcurrents.noaa.gov/ for an outage before rerunning `mise run data:fetch:gauges` or `mise run data:catalog` |
| `earthdata` | *A NASA Earthdata login is available and has not expired* | Run `mise run data:login:earthdata` to save a login to `~/.netrc` |
| `erddap` | *The NERACOOS ERDDAP answers, so a fetch can read the low-cost gauges' series* | Check https://data.neracoos.org/erddap/status.html for an outage before rerunning the fetch |
| `jq` | *`jq` is installed, which reads the site's manifests, the advisories `mise audit` reports, and the dry run of `mise lock` for `lock:check`* | On Ubuntu, WSL included, run `sudo apt install -y jq`, and elsewhere install it through the system's package manager |
| `lockfile` | *`uv.lock`, `docs/bun.lock`, and each task script's own lockfile resolve what their manifests declare, `pyproject.toml` and `.mise/config.toml` hold new releases out for the same number of days, `.mise/mise.lock` passes `mise lock --check` and locks no tool or version `.mise/config.toml` has dropped and no tool mise fails to resolve, each dependency in `docs/package.json`, `docs/kit/package.json`, and `tests/site/package.json` pins an exact version, no published advisory names a package version `uv.lock`, a script's lockfile, or `docs/bun.lock` pins or a tool version `.mise/config.toml` pins, beyond one `AUDIT_IGNORE` lists while no release patches it, `mise audit` leaves no pinned tool unchecked, and `docs/public/mise` matches the installer generated for `min_version` with the delays between GitHub retries removed* | Where the check names `mise lock`, run it, which adds each tool the lockfile lacks and prunes each tool or version no config declares, then delete by hand any section it keeps for a tool the config now names another way, and where it names the three windows, set `exclude-newer` in `pyproject.toml`, and `BUN_RELEASE_AGE` and `minimum_release_age` in `.mise/config.toml`, to the same number of days, and otherwise run `mise run lock:sync` to re-resolve every lockfile against its manifest, or move a package or a tool a published advisory names to the version the advisory gives as fixed, deleting the advisory from `AUDIT_IGNORE` where the check names it. Where `gh` holds no login, run `gh auth login`, since the check reads each advisory `AUDIT_IGNORE` lists through `gh api`. Where `uv audit`, `bun audit`, or `mise audit` could not reach its advisory database, or mise failed to resolve a tool, rerun once the network is back, and where the check names a tool `mise audit` left unchecked, name it in `.mise/config.toml` through a backend `mise audit` covers, such as `aqua`. Where the check names a dependency that pins no exact version, pin it at the version `docs/bun.lock` records. To refresh `docs/public/mise`, run `mise run lock:check -- --write-installer` |
| `opendap` | *PO.DAAC's OPeNDAP service answers, so a fetch can request the lines of each SWOT pass near the gauges* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `podaac` | *PO.DAAC's archive answers, so a fetch can download the whole of each SWOT pass the OPeNDAP service does not serve* | Check https://podaac.jpl.nasa.gov/ for an outage notice before rerunning the fetch |
| `urs` | *Earthdata Login answers, so a fetch can get the token it needs* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `usgs` | *The USGS Water Data API answers, so a fetch can read each USGS gauge's water levels and a catalog rebuild its monitoring location* | Check https://api.waterdata.usgs.gov/ for an outage before rerunning `mise run data:fetch:gauges` or `mise run data:catalog`, and where a fetch names the hourly limit on requests, rerun once the seconds it names have passed, or save an API key with `mise run data:login:usgs`, which raises that limit |
| `venv` | *`.venv` was built on the interpreter `.mise/config.toml` pins* | Run `mise x -- uv venv --clear` and then `mise x -- uv sync`, which rebuild `.venv` on the interpreter `mise` pins, since `uv sync` alone keeps a `.venv` whose interpreter still meets `requires-python` |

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

A new entry goes ahead of a `default` entry, which the [GNU Inetutils manual's description of the file](https://www.gnu.org/software/inetutils/manual/html_node/The-_002enetrc-file.html) places after every `machine` entry. The task closes by printing the account, the day its token expires, and how many days remain, adding what to do once a week or less is left, a threshold this project sets rather than Earthdata. Each login's subcommand, [`tidemark login earthdata`](commands.md#tidemark-login-earthdata), [`tidemark login usgs`](commands.md#tidemark-login-usgs), or [`tidemark login aviso`](commands.md#tidemark-login-aviso), lists each way it can fail.

## Save a USGS Key

The USGS Water Data API answers without a key up to an hourly limit on each address, which one whole fetch of every USGS gauge can spend, whereas a free [API key](https://api.waterdata.usgs.gov/docs/ogcapi/keys/) raises that limit. Its [signup form](https://api.waterdata.usgs.gov/signup/) asks for a first name, a last name, and an email address, beside an optional description of the use and the terms, then shows the key and emails it, usable at once. Each request to the API sends the key in its `X-Api-Key` header, read from the first of these holding one:

1. The `API_USGS_PAT` variable, which USGS's own Python and R clients read, so one `export API_USGS_PAT=...` serves all three
2. The `api.waterdata.usgs.gov` entry in `~/.netrc`

After signing up, log in once:

```bash
mise run data:login:usgs
```

The task prompts for the key without showing it, asks the API for one monitoring location with it, and only then writes that entry.

## Save the AVISO+ Login

AVISO publishes the SWOT Level 3 products through its [THREDDS server](https://tds-odatis.aviso.altimetry.fr/thredds/catalog/dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/catalog.html), whose catalog lists every file without a login, whereas each download and each OPeNDAP request takes the username and password of a free [AVISO+ account](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html). [`mise run data:fetch:swot l3`](../data/swot.md#fetching-level-3-passes) is the one command that fetches a Level 3 file, and it seeds every Level 3 pass the OCI snapshot `data.toml` pins holds without a login, so the login is optional, needed only for a pass the snapshot lacks, and a clone without it fetches every Level 2 pass. A teammate fetching the Level 3 products registers an account of their own, as for Earthdata. On an older account, add the SWOT Level 3 products on the **My products** page of [MY AVISO+](https://www.aviso.altimetry.fr/en/my-aviso-plus.html), since a new account holds every product from the start. Once AVISO's emails with the login details arrive, log in with the account's email address as the username:

```bash
mise run data:login:aviso
```

The task prompts for a username and password, asks the server for the first file of the reprocessed Level 3 Expert product with them, since an account holding the SWOT Level 3 products opens its Unsmoothed files the same way, and only then writes the `tds-odatis.aviso.altimetry.fr` entry beside the Earthdata entry in `~/.netrc`, which [`requests`](https://requests.readthedocs.io/) reads on every later request, so each Level 3 file arrives without a prompt. The `aviso` check above runs `tidemark login aviso --check`, which asks for the same file with the saved entry and passes a clone holding none, and
