# Reproduce

A result in ***Tidemark*** counts only when a fresh clone reproduces it, so the pages in this section take a reader from an empty directory to a machine that fetches the data and runs the comparison, using nothing the repository does not name, and set out what a change passes before it reaches `main`.

## Starting from Zero

A Windows machine first sets up Ubuntu under WSL 2 through `wsl --install`, run in PowerShell as an administrator, as [On Windows](clone.md#on-windows) sets out. Every step after it runs the same on macOS, on Linux, and in WSL:

1. `curl -fsSL https://tidemark.fyi/start | sh` installs `mise`, logs in to GitHub, clones the repository to `~/tidemark`, and installs each tool at the version `.mise/config.toml` pins, as [The Setup Script](clone.md#the-setup-script) sets out
2. `cd ~/tidemark` and then `mise test`, in a new terminal, run the suite against the clone, as [Before a Change Lands](gates.md) sets out
3. `tidemark replay <tag>` rebuilds the tables and site from the release's code and archived inputs. Where a site archive exists, it compares the two sites file by file and serves them side by side, as [Replaying a Release](sandbox/index.md#replaying-a-release) sets out
4. `http://127.0.0.1:4173/` and `http://127.0.0.1:4174/` open the release's site and the rebuild, read together page by page, with each file that differs named beside the visual it feeds
5. `http://127.0.0.1:4174/reproduce/sandbox/` opens the rebuild's [Sandbox](sandbox/index.md), which holds every visual on the site that reads data beside the files it reads and what the replay found for each

A replay reads the data snapshot by digest from the local OCI cache or GHCR. For 1.5.0, the snapshot includes [NOAA tide predictions](sandbox/index.md#historical-inputs-and-agreement) missing from the original release archives. Run `tidemark replay <tag> --from-oci --check` to check the snapshot without serving the sites. No Earthdata, USGS, or AVISO+ login is required.
