# From a Fresh Clone

Reproducing ***Tidemark*** starts from an empty directory and two things the repository cannot supply, which are [`mise`](https://mise.jdx.dev), the tool that installs everything else, and a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account for the satellite data. This page covers the path from a clone to a machine ready to fetch, in the order a new reader takes it.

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

### On Linux

On Linux, WSL included, the Claude Code hooks read each payload through [`jq`](https://jqlang.org/), and [Claude Code's sandbox](https://code.claude.com/docs/en/sandboxing#set-up-linux-and-wsl2) runs every command through `bubblewrap` and `socat`. Ubuntu's WSL image carries no `jq` or `socat`, and its desktop image carries no `socat`. The repository's `.claude/settings.json` stops Claude Code at startup where the sandbox cannot start, so one line installs whichever of them a machine lacks:

```bash
sudo apt install -y bubblewrap jq socat
```

On Ubuntu 24.04 and later, WSL included, AppArmor can stop bubblewrap from creating the user namespaces the sandbox needs. Where `sysctl kernel.apparmor_restrict_unprivileged_userns` prints `1`, add the AppArmor profile the sandboxing page's [setup for Linux and WSL 2](https://code.claude.com/docs/en/sandboxing#set-up-linux-and-wsl2) gives for `bwrap`, which applies to `bwrap` alone rather than to the commands it runs, and reload AppArmor:

```bash
sudo tee /etc/apparmor.d/bwrap > /dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
  include if exists <local/bwrap>
}
EOF
sudo systemctl reload apparmor
```

### On Windows

*Tidemark* runs on macOS and Linux, and on Windows, it runs in the Linux that [WSL 2](https://learn.microsoft.com/windows/wsl/install) provides, so a Windows machine first sets that Linux up:

1. Open PowerShell as an administrator, run `wsl --install`, and restart, which installs WSL 2 with Ubuntu
2. Open Ubuntu from the Start menu and choose the Linux username and password it asks for on its first launch
3. Inside Ubuntu, run the Linux line under [Install the Toolchain](#install-the-toolchain), `curl -fsSL https://mise.run/bash | sh`, which installs `mise` and activates it in bash, then open a new Ubuntu terminal
4. Run the line under [On Linux](#on-linux), `sudo apt install -y bubblewrap jq socat`, and add the AppArmor profile it describes where the `sysctl` check there prints `1`

Claude Code runs inside Ubuntu as well, installed there as on any Linux. Its sandbox runs on macOS, Linux, and WSL 2 alone, and the repository's `.claude/settings.json` stops it at startup wherever the sandbox cannot start, native Windows included, which [Claude Code's sandboxing page](https://code.claude.com/docs/en/sandboxing) explains.

Every command on this page then runs from Ubuntu, with the clone in the Linux home directory, rather than under `/mnt/c`, since Microsoft [advises keeping files in the WSL file system](https://learn.microsoft.com/windows/wsl/filesystems) when working from a Linux command line. An editor installed on Windows opens the clone through its WSL support, such as VS Code's [WSL extension](https://code.visualstudio.com/docs/remote/wsl), which `code .` starts from inside the clone.

## Check the Machine

`mise doctor project` runs one check for each thing a clone needs beyond the tools and prints whether each passed. The checks only read the machine, so on a fresh clone, the `venv` check fails until the first `tidemark` has built `.venv`, a `.venv` built on another interpreter fails it until the hint's two commands rebuild it, and the `earthdata` check fails until the login below is saved. A failing check prints the hint in the last column, which names the command that supplies what is missing or the status page to read when a service is down.

<!-- tidemark-checks -->

| **Check** | **What It Confirms** | **When It Fails** |
|---|---|---|
| `activated` | *`mise` is activated in the shell, which is what puts `.mise/bin` on the path* | On macOS, run `curl -fsSL https://mise.run/zsh \| sh`, and on Linux, WSL included, run `curl -fsSL https://mise.run/bash \| sh`, then open a new terminal, since activation reaches only a shell started after it. Where `mise` came from elsewhere, such as Homebrew, run `echo 'eval "$(mise activate zsh)"' >> ~/.zshrc`, or the bash form with `~/.bashrc`, in place of the installer |
| `claude` | *Claude Code, wherever it is installed, is 2.1.290 or later, the release the sandbox in `.claude/settings.json` is written against* | Run `claude update`, or update Claude Code through whatever installed it, such as mise or Homebrew, then start a new session |
| `clone` | *The clone carries its full history rather than a shallow copy of it* | Run `git fetch --unshallow origin` to download the rest of the history |
| `coops` | *The NOAA CO-OPS Data API answers, so a catalog rebuild can read each NOAA station's metadata* | Check https://tidesandcurrents.noaa.gov/ for an outage before rerunning `mise run data:catalog` |
| `earthdata` | *A NASA Earthdata login is available and has not expired* | Once the `urs` and `venv` checks pass, run `mise run data:login` to save a login to `~/.netrc`, since a failure in either of those checks fails this one as well |
| `erddap` | *The NERACOOS ERDDAP answers, so a fetch can read the low-cost gauges' series* | Check https://data.neracoos.org/erddap/status.html for an outage before rerunning the fetch |
| `hohonu` | *The Hohonu dashboard answers, so a catalog rebuild can read each gauge's sensor type and position* | Check https://dashboard.hohonu.io/ for an outage before rerunning `mise run data:catalog` |
| `jq` | *`jq` is installed, which `.claude/hooks/hook.sh` reads each hook payload's `cwd` through* | On Ubuntu, WSL included, run `sudo apt install -y bubblewrap jq socat`, which installs it beside the sandbox's two packages, and elsewhere install it through the system's package manager |
| `lockfile` | *`uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and each task script's own lockfile resolve what their manifests declare, and no published advisory names a package version `uv.lock`, a script's lockfile, or `docs/bun.lock` pins* | Run `mise run lock:sync` to re-resolve every lockfile against its manifest, or move a package a published advisory names to the version the advisory gives as fixed. Where `uv audit` or `bun audit` could not reach its advisory database, rerun once the network is back |
| `opendap` | *PO.DAAC's OPeNDAP service answers, so a fetch can request the lines of each SWOT pass near the gauges* | Check https://status.earthdata.nasa.gov/ for an outage before rerunning the fetch |
| `podaac` | *PO.DAAC's archive answers, so a fetch can download the whole of each SWOT pass the OPeNDAP service does not serve* | Check https://podaac.jpl.nasa.gov/ for an outage notice before rerunning the fetch |
| `sandbox` | *On Linux, `bubblewrap` and `socat` are installed, which Claude Code's sandbox runs every Bash command a session starts through* | On Ubuntu, WSL included, run `sudo apt install -y bubblewrap jq socat`, which installs both beside the `jq` the hooks read, and elsewhere install both through the system's package manager |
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
mise run data:login
```

When none of the three is set, the task prompts for a username and password. The prompt:

- Opens on a line naming where a free account is registered
- Offers the username the `urs.earthdata.nasa.gov` entry already holds, so a changed password is the one field left to fill
- Refuses an entry holding nothing but whitespace

The task checks what was typed against Earthdata before anything reaches disk, then writes the `urs.earthdata.nasa.gov` entry and creates `~/.urs_cookies` and `~/.dodsrc` wherever either is missing, so every later fetch authenticates without a prompt. It closes by printing the account it logged in as, the day that login's token expires, and how many days remain, adding what to do for the source the login came from, once a week or less is left, a threshold this project sets rather than Earthdata.

Every way the login can fail ends on one line naming what went wrong, the task that saves a new login, and the page a free account is registered on:

| **What Happened** | **What the Task Does** |
|---|---|
| Earthdata rejects the `urs.earthdata.nasa.gov` entry | *Reports it and prompts, and the typed login replaces that entry* |
| Earthdata rejects the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair | *Names that source and stops, since every fetch reads those variables first and would never reach `~/.netrc`* |
| Earthdata rejects the login typed at the prompt | *Says so and leaves every file as it was* |
| The typed password holds a space or a backslash | *Restores `~/.netrc`, since no entry can carry either one, and says to set `EARTHDATA_TOKEN` instead* |
| `~/.netrc` holds a line the standard library cannot read | *Names the file and the line it broke on, before asking for anything* |
| The token in `EARTHDATA_TOKEN` has expired, does not decode, or carries no readable expiry | *Names the reason, and offers a new token or unsetting the variable to fall back on `~/.netrc`* |
| No terminal answers the prompt | *Names the two variables that carry a login without one* |
| Earthdata cannot be reached at all | *Names the kind of failure and points at the status page* |

## The Data Directory

Each source's files, and the record of each run, sit in their own directory under `data/`, which git ignores, so nothing a fetch writes, the stakeholder shares, or a run records enters the repository.

| **Source** | **Directory** | **How It Arrives** |
|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | `data/swot/` | *`mise run data:fetch:swot` from PO.DAAC's OPeNDAP service, every pass within reach of a gauge, asking for the login above once where none is saved, as [The Satellite Passes](../sources/swot.md) sets out* |
| The [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | `data/gauges/` | *`mise run data:fetch:gauges` from the public [ERDDAP](https://data.neracoos.org/erddap/), every gauge's water level series, as [The Gauge Series](../sources/series.md) sets out* |
| The station catalog | `src/tidemark/gauges/stations.parquet` | *Shipped in the package and rebuilt by `mise run data:catalog` from the services [The Service Records](../reference/records.md) lists, as [Inside the Station Catalog](../sources/stations.md) explains* |
| The pass schedule | `src/tidemark/swot/` | *Shipped in the package and rebuilt by `mise run data:schedule` from the passes `data/swot/` holds, as [The Pass Schedule](../methods/schedule.md) explains* |
| The stakeholder | `data/provided/` | *Requested from the authors and placed by hand, a gauge's series under `data/provided/gauges/`, named for the gauge, in the form [A Series the Stakeholder Provides](../sources/series.md#a-series-the-stakeholder-provides) sets out* |
| The record of each run | `data/runs/` | *Written by every `tidemark run`, as [The Record of Each Run](../methods/graph.md#the-record-of-each-run) explains* |

- Each fetch records the request that filled its directory in a `manifest.json` there, so a rerun of the same request fetches only what its directory lacks, whereas a changed request empties the directory before the fetch writes.
- `mise run data:catalog -- --check` and `mise run data:schedule -- --check` each report how far a rebuild would differ from what the package ships, without writing anything.
- `mise run data:clean` removes everything under `data/` except `data/provided/` and `data/runs/`, after a confirmation prompt, and `mkdir -p data/provided` creates the stakeholder's directory in a fresh clone.
