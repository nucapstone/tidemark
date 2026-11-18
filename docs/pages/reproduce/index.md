# Reproduce

A result in ***Tidemark*** counts only when a fresh clone reproduces it, so the pages in this section take a reader from an empty directory to a machine that fetches the data and runs the comparison, using nothing the repository does not name, and set out what a change passes before it reaches `main`.

## Starting from Zero

A Windows machine first sets up Ubuntu under WSL 2 through `wsl --install`, run in PowerShell as an administrator, as [On Windows](clone.md#on-windows) sets out. Every step after it runs the same on macOS, on Linux, and in WSL:

1. `curl -fsSL https://tidemark.fyi/start | sh` installs `mise`, logs in to GitHub, clones the repository to `~/tidemark`, and installs each tool at the version `.mise/config.toml` pins, as [The Setup Script](clone.md#the-setup-script) sets out
2. `cd ~/tidemark` and then `mise test`, in a new terminal, run the suite against the clone, as [Before a Change Lands](gates.md) sets out
3. `mise replay <tag>` rebuilds the tables and the site of the release `<tag>` names from that release's own tars, compares the rebuild with the release's site file by file, and serves the two side by side, as [Replaying a Release](sandbox/index.md#replaying-a-release) sets out

A replay downloads the tars its release carries, takes about 12.7 GiB of disk for the clone and its rebuild, and runs for about 9 minutes on a Mac. No step needs an Earthdata, USGS, or AVISO+ login, since the replay fetches nothing beyond the release's own tars.

## Confirming the Replay

A replay's result is read on four kinds of page:

- The release's site at `http://127.0.0.1:4173` and its rebuild at `http://127.0.0.1:4174`, which the replay serves side by side, the release's own copy standing in for the live site, which follows `main`
- [The Sandbox](sandbox/index.md) of the rebuild, where the rebuild reports what its comparison found for each visual
- The [Findings](../findings/index.md) pages, which hold the results the tables feed
- [Before a Change Lands](gates.md), which covers how each change keeps a fresh clone working

## The Pages of This Section

[From a Fresh Clone](clone.md) installs the toolchain, checks the machine, and saves the logins the satellite data needs. [The Command Line](commands.md) then sets out every `tidemark` subcommand and what each of its options accepts, and [The Tasks](tasks.md) what each group of `mise` tasks is for and every task in it. [Before a Change Lands](gates.md) covers what a change has to pass before it reaches `main`, which is why a later clone finds the same declarations this one did. [The Sandbox](sandbox/index.md) holds every visual on the site that reads data, and only a replay's own rebuild of that page adds what the replay found for each.

A release's data can span several releases, since a release uploads only the tars no earlier release carries under the same name and SHA-256, and the `packs.json` its tag holds names the earlier release carrying each of the rest, as [The Release](../data/index.md#the-release) sets out. A fetch seeding from a release therefore downloads each tar from whichever release carries it and checks it against the SHA-256 the record pins. The record stays true because a published release is never deleted, and GitHub keeps the files of an [immutable release](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases) unchanged for as long as the release stands.
