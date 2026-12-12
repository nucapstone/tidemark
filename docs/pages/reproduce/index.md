# Reproduce

A result in ***Tidemark*** counts only when a fresh clone reproduces it, so the pages in this section take a reader from an empty directory to a machine that fetches the data and runs the comparison, using nothing the repository does not name, and set out what a change passes before it reaches `main`.

## Starting from Zero

A Windows machine first sets up Ubuntu under WSL 2 through `wsl --install`, run in PowerShell as an administrator, as [On Windows](clone.md#on-windows) sets out. Every step after it runs the same on macOS, on Linux, and in WSL:

1. `curl -fsSL https://tidemark.fyi/start | sh` installs `mise`, logs in to GitHub, clones the repository to `~/tidemark`, and installs each tool at the version `.mise/config.toml` pins, as [The Setup Script](clone.md#the-setup-script) sets out
2. `cd ~/tidemark` and then `mise test`, in a new terminal, run the suite against the clone, as [Before a Change Lands](gates.md) sets out
3. `tidemark replay <tag>` rebuilds the tables and the site of the release `<tag>` names from that release's own tars, compares the rebuild with the release's site file by file, and serves the two side by side, as [Replaying a Release](sandbox/index.md#replaying-a-release) sets out
4. `http://127.0.0.1:4173/` and `http://127.0.0.1:4174/` open the release's site and the rebuild, read together page by page, with each file that differs named beside the visual it feeds
5. `http://127.0.0.1:4174/reproduce/sandbox/` opens the rebuild's [Sandbox](sandbox/index.md), which holds every visual on the site that reads data beside the files it reads and what the replay found for each

A replay takes about 12.7 GiB of disk for the clone and its rebuild and runs for about 9 minutes on a Mac. Its seed downloads the tars its release carries through the `gh` login the setup script makes, and no step needs an Earthdata, USGS, or AVISO+ login, since the replay fetches nothing beyond the release's own tars.
