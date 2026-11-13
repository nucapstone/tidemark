# The Weekly Release

Every week's release follows one path from the version bump to a published GitHub Release, and `.github/CONTRIBUTING.md` → Releasing Every Week holds its conventions, meaning the weekly cadence, the bare version, the tag, the milestone, and the release itself, beside the steps a teammate takes with the bump. This file holds the steps the user runs through a session, which file the bump issue, put the week's data on the draft and publish it, roll the milestones over, and place an issue in the open milestone, since each one writes to GitHub and waits on the user's approval, beside The Release's Data, which sets out what each release carries and how a clone seeds from it.

## Opening the Week

1. File the bump issue through `/file bump`, which fills the fixed body at `.claude/skills/file/bump.md` with the version the open milestone ships, its title padded to three parts (*`0.5.0` for `0.5`, `1.0.1` for `1.0.1`*), then create its worktree per `.claude/docs/git-workflow.md` → Creating an Issue Worktree.

2. Take the bump from its worktree to its pull request per `.github/CONTRIBUTING.md` → Releasing Every Week, opening the pull request through `/deliver`, which fills the bump's fixed body in place of drafting one, and remove the worktree with `/cleanup <N>` once the user merges it. A bump into a major release runs `mise bump -- --major` in place of `mise bump` (*`0.5.0` to `1.0.0`*), and one into a patch release runs `mise bump -- --patch` (*`1.0.0` to `1.0.1`*).

3. Open the draft from the Releases page once the merge fires `.github/workflows/draft.yml`, whose paths `.claude/docs/ci.md` → The Draft on Every Merge sets out, and recover a deleted draft either by letting the next merge land or through `workflow_dispatch` under Actions → 🌊 Draft → Run workflow.

## Release Day

Release day is one command, `mise run gha:roll`, which puts the week's data on the draft, publishes the draft, and rolls the milestones over, so nothing about the release waits on a step done earlier in the week or on a clock. A release is published only through it and never through the Publish button on the Releases page, because the button publishes a draft whatever data it carries, and an [immutable release](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/immutable-releases) takes no file once it is published.

1. Draft both milestone descriptions and see the plan. A session holds no terminal, so `--yes` ahead of the task name answers the task's confirm prompt:

   ```bash
   mise run --yes gha:roll -- --dry-run
   ```

   The plan opens on a line for each condition a later step needs, each reading `ready` or `refused` beside the command that settles it, as The Preflight below sets out, and the task sends nothing. With no `--closing` or `--opening` given, it drafts the released milestone's notes from its merged pull requests, and the next milestone's description from the open issues, under `.cache/roll/<title>/`, and shows each beneath the plan.

2. Rewrite either draft where it needs it. Each opens on one line saying what the release is, then the Tidings header over a bullet for each pull request or issue, outside the labels `.github/release.yml` files under `🦞 Fixes` and `⛵ Tooling`. Keep the bullets naming the major changes a reader would notice (*a page, a data source entering the pipeline, an analysis step*), each a sentence in the voice of `.claude/rules/writing-style.md`, merge related ones into one, and drop small pages. `--closing` and `--opening` name another file in place of a draft, and `--due` another date in place of a week after the released milestone's.

3. Run the same command again, and set the plan it prints and both descriptions before the user in the approval modal. The task refuses a description that fails `drafts:lint` or holds no text, because an empty description sent to GitHub blanks the milestone's. A roll into a major or a patch release adds `--next <title>` to this run, the next, and any run finishing one that stopped partway (*`--next 1.0` after `0.5`, `--next 1.0.1` after `1.0`*), so the plan names that milestone. The title takes a major and a minor version or one with a patch as well, and a patch of zero is left out of the milestone it opens (*`--next 1.0.0` opens `1.0`*), so each release ships from one milestone title. The task refuses a title of any other form and one naming no later version than the released milestone's.

4. Once the user approves, run it without `--dry-run` from a checkout of `main`'s head holding nothing uncommitted, such as `worktrees/main` after `git pull --ff-only`, on a machine holding The One-Time Logins below. The run fetches every source, so it takes as long as the fetches do, and its output names each step as it goes. Adding `--refresh` to the run passes it to `gha:attach`, which asks every source for every file again, as Revisions Between Releases below sets out.

### The Roll Step by Step

1. Reads, through `Shipment` in `.mise/tasks/gha/roll.py`, every open milestone, the one of the lowest version as the released one (*`0.4`*), and the draft carrying its version (*`0.4.0`*), the one lookup `gha:attach` reads as well
2. Where the draft is unpublished, fetches `main` from `origin` and records the commit it heads
3. Checks each condition The Preflight below names, and stops before any fetch where one does not hold
4. Runs `mise run --yes gha:attach`, with `--refresh` where the roll was given it, which puts the week's data on the draft, as The Data Step below sets out
5. Reads the draft again and checks that it carries, for every tar a `Pack` names, exactly the files `data/packs/` holds, each file's `state` reading `uploaded` and its listed digest the SHA-256 of the file there, `NOTICE.md` as the pack wrote it, and `site.tar` whole, as `Shipment.differing` reads them, naming each file that differs
6. Fetches `main` again and checks that it still heads the recorded commit, so the data were packed from the commit the tag is about to land on
7. Publishes the draft as `🌊 Draft` left it, which writes the tag at whatever `main` heads, the commit the data were packed from
8. Runs `🌊 Pages` on `main` on every run, with the published release as its `published` input, which deploys the site again so each stamp naming that release links its tag page
9. Opens the next minor release's milestone (*`0.5`*), or the one `--next` names ahead of a major or a patch release (*`1.0` after `0.5`, `1.0.1` after `1.0`*), due a week after the released one, or on the date `--due` gives for a week with no release
10. Moves every open issue and pull request into it by number
11. Closes the released milestone, which does not close on its own even at 100% completion

It sends the due date at noon UTC, because GitHub keeps only a calendar date for `due_on`, read in a time zone behind UTC, so a midnight UTC timestamp reads back as the day before, and it stops before moving anything where GitHub reads the date back as another day. A run that stopped partway finishes on the next one, which skips each step the earlier run took rather than sending it again, so a run whose draft is already published skips the data step and goes straight to the deploy and the milestones. The deploy runs again on each run, so one whose dispatch failed reaches the site on the next.

### The Preflight

The roll checks, within seconds and before any fetch, each condition a later step needs, prints a line for each, and refuses where any does not hold, naming the command that settles each:

| **Condition** | **Command That Settles It** |
|---|---|
| Each login a fetch reads, as `tidemark login <source> --check` reads it | *`mise run data:login:<source>`* |
| A checkout holding nothing uncommitted | *Commit or set aside each change `git status` names* |
| A checkout at the commit `main` heads | *`git switch --detach origin/main`* |
| Every check run on that commit passed | *`gh run list --commit <sha>`, then wait for each run it lists or rerun it with `gh run rerun`* |
| No open issue in the released milestone | *Close each or move it to a later milestone, as `gh issue list --milestone <title>` lists them* |
| The memory `mise run data:measure -- --check` holds, about 12.9 GB | *Run the roll on a machine holding more* |

A published draft skips the checks the data step needs, since the run goes straight to the deploy and the milestones. `tidemark update` prints the same plan before it offers the roll.

### The Data Step

1. Refuses a checkout holding an uncommitted change, or whose `HEAD` is another commit than the one `main` heads once `git fetch origin main` runs, since the tars must hold what that commit's fetches write
2. Reads the draft through `Shipment` as the roll does, refusing a release that is already published
3. Runs, once each and in the order of the packs, every command `Pack.fetch` names, as `Pack.fetches` lists them for `tidemark update` as well, meaning `mise run data:catalog -- --check`, which asks no service and takes no `--refresh`, `mise run data:fetch:coast`, `mise run data:fetch:gauges`, `mise run data:fetch:geoid`, `mise run data:fetch:gnss --refresh`, `mise run data:fetch:swot --yes`, and `mise run data:fetch:swot l3 --yes`, each ending on `--refresh` under `gha:attach -- --refresh`, so every source is asked for what changed rather than packed as `data/` happens to hold it, and stops before packing where any of them exits nonzero, naming each that failed
4. Runs `mise run data:pack`, which refuses before clearing or writing any tar where the catalog's answers, the coastline, a gauge, the grid, NGL's table, or a SWOT file holds no file beyond its `manifest.json` and `revisions.json`, and otherwise writes again each tar whose record of what it was packed from reads otherwise or whose files are not whole, keeping every other tar as it stands, as Packing the Tars below sets out
5. Runs `mise run data:excerpt -- --check`, then the check of each record `Rebuild` in `tidemark.sources.storage.releases` names, `mise run data:schedule -- --check`, `mise run data:compare -- --check`, and `mise run data:measure -- --check`, which rebuild the example passes, the shipped schedule, the comparison, and the findings from exactly the parts `parts.json` records against the store just packed, and stops where any fails
6. Reads the draft again through `Shipment`, since the read before the fetches is minutes old, refusing a release published meanwhile
7. Replaces the draft's `site.tar`, where it carries one, with the `github-pages` artifact of the newest successful `🌊 Pages` run on the commit checked out, refusing before the draft changes where no run kept its site
8. For each tar, keeps each file the draft carries whose `state` reads `uploaded` under the digest of the file of its name in `data/packs/`, printing a line for each, deletes through `gh release delete-asset` every other file of the tar the draft carries, meaning one listing another digest or none, one in another state, and one the pack holds under no such name, and then uploads through `gh release upload` the files the pack holds that the draft lacks, so a piece left past a shrinking piece count or by an upload cut short never survives beside the new set

It records each step it finishes in `.cache/roll/steps.json` beside the commit checked out and the UTC day, so a rerun from the same commit on the same UTC day after a failure or a stopped machine prints a `kept` line for each finished step and starts at the one that failed. A step counts as finished only while each step it read finished when it did then, so a fetch run again runs the pack and every check after it again, and a checkout at another commit or a run on a later UTC day runs every step, as `mise stamp` keys a passing run to its day. A change to `data/` made outside the roll is not seen, so `mise run gha:attach -- --refresh` starts from no record and runs every step again.

It records nothing on the draft beyond the tars and the site, meaning no stamp asset, no label, no text in the body beyond the line `gha:cut` opens the notes on, which names `mise run site:replay -- <version>`, and no change to the draft's target, which stays `main` as `🌊 Draft` sets it, so the release always slices off `main`'s latest commit. The roll's own run is the one record that ties the tars to a commit, because it reads `main`'s head before attach runs and again right before it publishes.

### The Refusals

Every refusal stops the run before the write it guards and names the command to run again, which for the roll is the exact `gha:roll` command the run was given, with the files, the due date, and the next milestone spelled out, run with `--yes` ahead of the task name from a session.

| **Refusal Opens On** | **Printed By** | **What to Do, Then Run Again** |
|---|---|---|
| `--next X is not a major and a minor version` or `names no later version` | `gha:roll` | *Name a title such as `1.0` or `1.0.1` past the released milestone* |
| `No milestone is open` | `gha:roll`, `gha:attach` | *Open the milestone the week's release ships from* |
| `No release carries X` | `gha:roll`, `gha:attach` | *Let the bump's merge fire `🌊 Draft`, or run it under Actions → 🌊 Draft → Run workflow* |
| `Milestone X has no due date` or `is open due` another date | `gha:roll` | *Pass `--due` for a released milestone with no date, or the date the open milestone already carries* |
| `X fails drafts:lint or holds no text`, or `Drafted X` | `gha:roll` | *Rewrite the description file the line names* |
| `Each refused line above names a condition` | `gha:roll` | *Run the command beside each `refused` line* |
| `The checkout holds uncommitted changes` | `gha:attach` | *Commit or set aside the changes, or run from `worktrees/main`* |
| `The checkout is at X rather than main's head Y` | `gha:attach` | *Run `git pull --ff-only` in a checkout of `main`* |
| `X is published` | `gha:attach` | *Nothing, since the release is out and the next draft takes the data on the next release day* |
| `mise run data:fetch:... failed` | `gha:attach` | *Read the failure line the fetch printed above it, such as a login to save again or a service to wait on* |
| `mise run data:catalog -- --check failed` | `gha:attach` | *Read what the check names. A station rebuilt differently, or an answer named missing, leaves the shipped table behind the recorded answers, so rerun `mise run data:catalog`, commit its table and `parts.json` through a pull request, move the `data/gauges/catalog/` that rebuild wrote into this checkout's `data/gauges/`, and run the task again from the new head* |
| `mise run data:schedule -- --check failed`, `mise run data:excerpt -- --check failed`, `mise run data:compare -- --check failed`, or `mise run data:measure -- --check failed` | `gha:attach` | *Read what the check names. A table rebuilt differently, or a recorded part named missing or differing after the fetch replaced it as revised, leaves the shipped tables behind the store, so run `tidemark update`, as Bringing the Tables Up to Date below sets out, merge what it changed, and run the roll again from the new head* |
| `No run of 🌊 Pages on X kept its site` | `gha:attach` | *Run 🌊 Pages on `main` under Actions, then run the task again* |
| `mise run data:pack failed` | `gha:attach` | *Run the fetch each failure line names, since a directory holding no file would leave its tar partial* |
| `site.tar holds X, whose terms docs/licenses.toml does not list` | `gha:attach` | *List the terms in `docs/licenses.toml`, or take the source's data out of the site and its entry out of `docs/licenses.toml`* |
| `mise run gha:attach failed` | `gha:roll` | *Read attach's own refusal above it* |
| `X was published while the data were packed` | `gha:roll`, `gha:attach` | *Nothing beyond the roll's rerun, which skips the data step and rolls the milestones over* |
| `X and data/packs/ differ in Y` | `gha:roll` | *Nothing beyond the rerun, whose attach replaces each file that differs* |
| `main moved from X to Y after the data were packed` | `gha:roll` | *Run `git pull --ff-only`, since a merge landed while the data were packed* |

### Bringing the Tables Up to Date

A new SWOT cycle or a revised pass can move the shipped tables, and then the attach's checks refuse the release until the tables are rebuilt from the store. `tidemark update`, which `mise run data:update` runs, takes that whole path from a clean checkout on a machine holding The One-Time Logins below:

1. Confirms each login and that the checkout holds nothing uncommitted, naming the login task for one that is missing
2. Runs every fetch the attach runs, from the `Pack.fetches` list both read, every one at once but the SWOT fetches, which `Pack.fetch_all` runs after them one at a time so two worker pools never hold memory together
3. Runs the check of each record `Rebuild` names, and rebuilds each record whose check fails
4. Renders the page regions through `mise run docs:render`, and runs `mise run py:affected` and `mise run site:affected` over the tables that changed
5. Offers to commit what changed to a new branch for a pull request, or, where nothing changed and the checkout is `main`'s head, offers the roll below the plan its dry run prints

Each question offers a default, which `--yes` takes without asking, and under `--yes` the roll is never offered, so a session runs `mise run data:update -- --yes` and opens the pull request from what it lists. The run ends on one report, exiting 0 where nothing changed, 3 where it lists the files that changed, and 1 where it names the step that stopped it beside the command that runs that step again.

### The One-Time Logins

The data step fetches from every source on the machine running the roll, so that machine holds each login below once, beside the `gh` login every release write already needs.

| **Login** | **Saved By** | **Read By** |
|---|---|---|
| GitHub | `gh auth login`, holding the `repo` scope | *Every read and write the roll and attach send, and every seed* |
| NASA Earthdata | `mise run data:login:earthdata` | *The SWOT Level 2 fetch* |
| AVISO+ | `mise run data:login:aviso` | *The SWOT Level 3 fetch, for each pass no release carries* |
| USGS | `mise run data:login:usgs`, optional | *The USGS gauges' fetch, whose key raises the hourly limit a `--refresh` of every whole record would otherwise spend* |

osmdata, NOAA's CO-OPS, the NERACOOS ERDDAP, PROJ's CDN, and NGL's server take no login.

### A Midweek Refresh

`mise run --yes gha:attach` runs the data step alone, once the user approves it, from the same kind of checkout the roll needs. It replaces each file of the draft's tars that differs from what the sources hold that day, and the draft's site, and records nothing else, so a run ahead of release day surfaces a failing fetch or upload early, and the roll on release day runs it again in any case. Under `-- --refresh` every fetch seeds from no release and asks its source for every file again, which carries onto the draft a revision the fetches' own checks miss, as Revisions Between Releases below sets out.

## The Release's Data

Each weekly release carries one Zstandard tar for each source the analysis or a page reads, so a release's results stay paired with the readings behind them and a fresh clone seeds from the newest release carrying them before it asks any source for its readings. A release packs everything a fetch writes that a drawing on the site or a later analysis could read, and leaves out only what a fetch writes again from the packed files or what is not the project's to share.

### The Tars

| **Tar** | **Holds** | **Fetched By** |
|---|---|---|
| `catalog.tar.zst` | *The answers the NERACOOS ERDDAP, NOAA's services, and the USGS gave the last catalog rebuild, beside their `manifest.json` and the `answers.json` index* | `mise run data:catalog -- --check` |
| `coast.tar.zst` | *The cut of the OpenStreetMap coastline beside the `manifest.json` recording the day of the OpenStreetMap data osmdata derived it from* | `mise run data:fetch:coast` |
| `coops.tar.zst` | *Each NOAA station's `manifest.json`, its months, its recorded monthly means, and its `revisions.json`* | `mise run data:fetch:gauges` |
| `erddap.tar.zst` | *Each gauge's `manifest.json`, ranges, and `revisions.json` the NERACOOS ERDDAP serves* | `mise run data:fetch:gauges` |
| `geoid.tar.zst` | *The GEOID18 grid beside its `manifest.json`* | `mise run data:fetch:geoid` |
| `gnss.tar.zst` | *NGL's table of MIDAS velocities beside the `manifest.json` recording the day NGL wrote it* | `mise run data:fetch:gnss --refresh` |
| `swot-expert.tar.zst` | *The Level 2 Expert file's `manifest.json`, its `revisions.json`, and every pass's part* | `mise run data:fetch:swot --yes` |
| `swot-unsmoothed.tar.zst` | *The Level 2 Unsmoothed file's `manifest.json`, its `revisions.json`, and every pass's part, in numbered pieces* | `mise run data:fetch:swot --yes` |
| `swot-l3-unsmoothed.tar.zst` | *The Level 3 Unsmoothed file's `manifest.json`, its `revisions.json`, and every pass's part, cut through AVISO's DAP2 service and holding what `tidemark pack` adds, in numbered pieces* | `mise run data:fetch:swot l3 --yes` |
| `usgs.tar.zst` | *Each USGS gauge's `manifest.json`, ranges, and `revisions.json`* | `mise run data:fetch:gauges` |

- `Pack` in `tidemark.sources.storage.releases` declares each tar, its name, the command that fetches its files, and what one file counts as, and each record that fetches a source declares the `Pack` its files travel in and the `Credit` its tar opens on, which `holders` in `tidemark.tooling.cli.pack` gathers
- `tidemark pack` adds what `AvisoSubset.added` names to each Level 3 part ahead of packing, leaving every variable and `manifest.json` as the fetch wrote them, so each part is a Value-Added Product, and fails on a tar reading back with a part lacking them, per `swot-data.md` → The AVISO License
- `mise run data:pack -- --release <tag>` writes the Level 3 tar an earlier release carries into `.cache/repacked/<tag>/` as that modified product, keeping the tar's manifest, so the tag's own code reads it as before, and `mise run data:downloads` prints how many times GitHub has served each release's Level 3 tar
- A release also carries `site.tar`, the site `🌊 Pages` deployed for the commit the data were packed from, which `Release.site` in `tidemark.sources.storage.releases` names and `mise run site:replay` compares a rebuild with
- A `revisions.json` travels in a tar wherever a fetch has written one, as Revisions Between Releases below sets out

### Left Out of Every Tar

| **Left Out** | **Because** |
|---|---|
| *The SWOT samples table in `data/swot/samples/`* | Every SWOT fetch and every run reads a part's samples into the folder wherever its file is missing or records another digest of the part, so a seeded clone fills it, and the samples are the larger part of what `data/swot/` holds |
| *`data/provided/`* | It holds the stakeholder's files, which reach a clone by hand rather than through a fetch and are not the project's to share onward |
| *`data/runs/`* | It holds the record of each run, which `tidemark run` computes again from the inputs the tars carry |
| *`data/packs/`* | It holds the tars themselves, beside the record of what each was packed from |
| *The station catalog, the pass schedule, and the example passes* | They ship with the package in git |

### The Reach

Each SWOT file keeps every pass within 50 km of a gauge, the default `reach_m` and `unsmoothed_reach_m` hold in `tidemark.analysis.pipeline.config`, the radius Vega-Gimenez and colleagues kept after testing radii out to 100 km. The tars therefore carry every sample a search radius up to that reach reads, and the reach stays where it is, since a narrower one would shrink the Unsmoothed and Level 3 tars only by changing what the analysis can read.

### The Credits

`docs/licenses.toml` declares each license and each source's terms, read through `Licensing` in `tidemark.site.citations.licenses`. Each tar opens on a `CREDITS.md` naming each source the declaration lists it under and how the fetch cut its files, from the `Credit` the record fetching it declares, above a section for each of those sources and every license the declaration names the tar under. Each section sets who produced the data, the citation in `docs/references.bib`, the acknowledgment the terms ask, and each passage of the terms a copy shared onward keeps, quoted beneath the address the terms sit at. No seed moves the file into `data/`.

`tidemark pack` writes `NOTICE.md` beside the tars, holding every source whose terms are established and every license, and `gha:attach` puts it on the draft beside them. `docs:render` writes the Credits section of `docs/pages/data/index.md`, which sets every source's notice in `site.tar`, and `docs/public/CREDITS.md`, which sets every license's. `tidemark pack` refuses a tar holding a source with no terms, and `gha:attach` refuses `site.tar` the same way, before anything is fetched or sent.

| **Tar** | **Terms Read At** | **Credited As** |
|---|---|---|
| `catalog.tar.zst` | *The terms `erddap.tar.zst`, `coops.tar.zst`, and `usgs.tar.zst` read, beside those of the NGS Data Explorer and VDatum* | As each of those sources is, one heading naming them above a section apiece |
| `coast.tar.zst` | *OpenStreetMap's copyright page* | The Open Database License, as © OpenStreetMap contributors, with osmdata as the source |
| `coops.tar.zst` | *The NOAA CO-OPS disclaimers page* | NOS's request for attribution, beside CO-OPS's caution on preliminary readings |
| `erddap.tar.zst` | *The license each NERACOOS gauge dataset declares* | Free use and redistribution, not for legal use |
| `geoid.tar.zst` | *PROJ's README for the grids it converted from NOAA's* | Public domain, produced by NGS |
| `gnss.tar.zst` | *NGL's home page* | The citation NGL requests for its data products, quoted from its terms |
| `swot-expert.tar.zst`, `swot-unsmoothed.tar.zst` | *NASA's data use policy* | CC0 with the product's citation and DOI |
| `swot-l3-unsmoothed.tar.zst` | *The AVISO License* | The four items §3.1 requires, each modification among them, beside §3.2 quoted unmodified and the coastline's Open Database License |
| `usgs.tar.zst` | *USGS's copyrights and credits policy* | Public domain with credit requested, beside USGS's caution on provisional readings |

### Packing the Tars

- `tidemark pack` packs each file under its path below `data/`, in the order of those paths, with no time, owner, or group of its own and mode `0o644`, at zstd level 10 with long-distance matching over a 2^27-byte window, its frame closing on the checksum of its content, so the same files always pack into the same bytes and a seed detects a tar joined from two packs
- A tar reaching the 2 GiB GitHub allows a [release file](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) is written across numbered pieces, `swot-unsmoothed.tar.zst.1` and on, each filled to that size before the next opens, which is what lets `Pack.held` tell a whole set in `data/packs/` from one cut short
- Beside each tar, once the tar is whole, `tidemark pack` writes `Packed` from `tidemark.sources.storage.releases` as the JSON file `Pack.packed` names (*`coops.json`*), holding the fingerprint of each record whose files the tar holds under its directory below `data/`, the text of the tar's `CREDITS.md`, the SHA-256 digest of `tidemark/sources/storage/releases.py`, which writes every tar, and the zstd version `compression.zstd.zstd_version_info` reads
- The next pack keeps a tar whose record reads the same and whose files `Pack.held` reads as whole, writes every other tar again, and removes every other file an earlier pack left in `data/packs/`, so a piece past a shrinking count never reaches an upload
- A tar written again from files that did not change, as after an edit to that module's wording, holds the same bytes, so attach finds its digest on the draft already and keeps the file there

### Seeding a Clone

Where a fetch lacks something a release could hold, and except under `--refresh`, it first reads, through `gh release list` and then `gh release view` on each tag newest first, the newest release the repository has published that carries the tar it seeds from, passing over a release that carries none, as one published from the browser does, so such a release never forces a fetch from nothing, and over a release later than the package's version, so a checkout of a tag from 1.2.0 on reads the tar of its own release.

- A NOAA station takes each month it lacks wherever it holds no month, records another request, or is still operated with its newest reading from before the release was published, and the gauges the NERACOOS ERDDAP serves, whose whole series fetch in under a minute, stay out of the seed while their tar keeps each release paired with its readings
- A USGS gauge takes each range it lacks wherever it holds none or records another request, once the fetch has read its monitoring location, and a rerun then asks the USGS Water Data API only for the readings modified since the newest modification the release holds, since fetching a whole record sends the API many requests against its hourly limit on requests without a key
- A SWOT file takes the part of each pass it lacks that began before the release was published, wherever its directory holds nothing yet or records the same fetch, and the Level 3 seed reads the release alone, needing no AVISO+ login
- A NOAA station, a USGS gauge, and a SWOT file each add to their `revisions.json` every replacement the release's records that theirs lacks, and a SWOT file takes no part the listed file of its pass revises, as a release packed before AVISO reprocessed the pass holds
- The OpenStreetMap coastline, the GEOID18 grid, and NGL's table are each taken where their directory does not keep the file, wherever the release's `manifest.json` records a cut from the same address to the same box, the same grid, or a table from the same address
- Under `--release`, a fetch of the SWOT files or the NOAA stations seeds from the one release a tag or a day names and fetches nothing, a Level 3 tar recording another manifest taking the place of its directory whole, whereas the ERDDAP and USGS gauges stay out of that seed for the reason **[`tidemark fetch gauges`](https://tidemark.fyi/reproduce/commands#tidemark-fetch-gauges)** gives
- The seed takes the tar, or each of its pieces once the one before is read, from `.cache/releases/`, downloading there what that folder lacks and checking each against the SHA-256 digest GitHub lists for it, reads them as one stream into a staging directory under `data/`, and moves each file into place with one rename, so a fetch stopped partway leaves nothing half written
- A clone whose `gh` holds no login that reads the private repository prints why it seeded nothing and fetches every source whole, whereas a fetch under `--release` prints one failure line naming the release and exits 1

### Revisions Between Releases

A published release keeps what it shipped with, so a revision its source makes afterward reaches the next release through the fetch ahead of it. That fetch replaces what its own checks show revised and records each replacement through `Replacements` in `tidemark.sources.storage.store`, in the `revisions.json` that `Store.revisions` names beside the directory's `manifest.json`.

| **Source** | **Replaced Once** | **Evidence** |
|---|---|---|
| A NOAA station | *NOAA has verified a month since, or a month's verified monthly mean has changed, as `CoopsSeries.months` reads them* | `VERIFIED`, `MEAN` |
| An ERDDAP gauge | *A run of days before the newest reading's day tallies otherwise on the ERDDAP, as `ErddapRanges.changed` and `Series.replaced` read it* | `TALLY` |
| A USGS gauge | *A run of days before the newest reading's day holds a reading USGS modified after the newest modification the gauge held, as `UsgsSeries.revised` reads it* | `MODIFIED` |
| A Level 2 file | *The listing names a pass's file under another CRID or product counter, as `Granule.revises` reads it* | `CRID`, `COUNTER` |
| The Level 3 file | *The catalog lists a pass under `reproc` whose part reads `forward`, as `AvisoPass.revises` reads it* | `REPROC` |

- Each entry names the range of the series or the pass's file the directory holds now, the file the fetch removed where the source renamed the pass, the instant of the fetch, and the evidence, and the file adds entries across fetches, oldest first
- A directory a changed request empties loses its record with its files, since the record describes data the directory no longer holds
- Each fetch prints how many months, ranges, or passes it replaced as revised beside how many it fetched for the first time, the gauges in the columns of their ledger and each SWOT file in the rows of its own
- `mise run gha:attach -- --refresh`, or `mise run gha:roll -- --refresh` on release day, carries a revision these checks miss onto the draft, such as a NOAA correction to a reading's flags that leaves its month's verified mean as it was, or a correction a source announces, by running every fetch under `--refresh`, which seeds from no release and asks the source for every file again, carrying the revision into the data with no entry, since only what the checks show enters the record

### Main's Commit

`🌊 Draft` cuts the draft with `main` as the place its tag will be written, and nothing in the data step changes that, so publishing writes the tag at `main`'s latest commit as it always has. The roll ties the tars to that commit inside its own run instead, in that attach refuses a checkout off `main`'s head, the roll records the head before attach runs, and it reads the head again right before it publishes, publishing nothing where a merge landed in between.

## Placing an Issue in the Open Milestone

An issue or a pull request opened without a milestone, such as one filed in the browser, joins the open milestone when the user approves `mise run --yes gha:place`, after `-- --dry-run` has printed each one the run would place.

## GitHub's Draft Semantics

| **Flag** | **Effect** |
|---|---|
| `--draft` | Creates no tag, which lands only when the draft is published, so until then the Release URL takes the `releases/tag/untagged-<sha>` form, and GitHub regenerates that slug when the draft is edited, leaving the Releases page as the stable way to the draft |
| `--generate-notes` | Runs at draft creation, populating the body with the PR list categorized through `.github/release.yml` immediately, so every PR merged that week sorts under its label's category in the file's priority order, a PR with two labels files under the earlier category, and an unlabeled PR lands under *Other*, which is the cue to label it before publishing |
| `--target` | Names the branch or commit the tag is created from, so passing `main` writes the tag at whatever `main` holds when the draft is published rather than at the commit the draft was made from |

## Milestones

An issue or a pull request joins a closed milestone by number (*`gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<M>`*), since the `--milestone` title lookup on `gh issue edit` and `gh pr create` resolves against open milestones only.
