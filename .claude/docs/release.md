# The Release

A release follows one path from the version bump to a published GitHub Release, and `.github/CONTRIBUTING.md` → Publishing a Release holds its conventions, meaning publishing once the work is ready rather than on a date, the bare version, the tag, the milestone, and the release itself, beside the steps a teammate takes with the bump. This file holds the steps the user runs through a session, meaning filing the bump issue, putting the files `packs.json` pins on the draft and publishing it, rolling the milestones over, and placing an issue in the open milestone, since each one writes to GitHub and waits on the user's approval, beside The Release's Data, which sets out what each release carries and how a clone seeds from it.

## Opening a Release

1. File the bump issue through `/file bump`, which fills the fixed body at `.claude/skills/file/bump.md` with the version the open milestone ships, its title padded to three parts (*`0.5.0` for `0.5`, `1.0.1` for `1.0.1`*), then create its worktree per `.claude/docs/git-workflow.md` → Creating an Issue Worktree.

2. Take the bump from its worktree to its pull request per `.github/CONTRIBUTING.md` → Publishing a Release, opening the pull request through `/deliver`, which fills the bump's fixed body in place of drafting one, and remove the worktree with `/cleanup <N>` once the user merges it. A bump into a major release runs `mise bump -- --major` in place of `mise bump` (*`0.5.0` to `1.0.0`*), and one into a patch release runs `mise bump -- --patch` (*`1.0.0` to `1.0.1`*).

3. Open the draft from the Releases page once the merge fires `.github/workflows/draft.yml`, whose paths `.claude/docs/ci.md` → The Draft on Every Merge sets out, and recover a deleted draft either by letting the next merge land or through `workflow_dispatch` under Actions → 🌊 Draft → Run workflow.

## Release Day

Release day is one command, `mise run gha:roll`, run in the checkout whose `mise run data:pack` wrote the `packs.json` on the commit `main` heads, which watches the runs on that commit while it runs every check `mise run site:replay` runs once over that checkout's `data/`, each with an empty Hamilton cache, and stages a sample of the SWOT samples table's parts again, puts the files `packs.json` pins and the site on the draft, publishes the draft at that commit once the draft carries every pinned file and `main` still heads it, and rolls the milestones over. It fetches and packs nothing, writes none of the tables its checks rebuild, and reads no login beyond `gh`'s, so a release carries the files the newest `tidemark update` pinned and a pull request merged, as Updating the Data below sets out. A release is published only through the roll and never through the Publish button on the Releases page, because the button publishes a draft whatever files it carries, and an [immutable release](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/immutable-releases) takes no file once it is published.

1. Draft both milestone descriptions and see the plan. A session holds no terminal, so `--yes` ahead of the task name answers the task's confirm prompt:

   ```bash
   mise run --yes gha:roll -- --dry-run
   ```

   The plan opens on a line for each condition a later step needs, reading `ready`, `waiting` for a run the publish waits on, `review` for a description this run drafted, or `refused` beside the command that settles it, as The Preflight below sets out. Where the draft is unpublished, the dry run then runs the checks and stages the samples again, as step 4 of The Roll Step by Step below sets out, watching no run and printing on standard error how long each stage took. A refused condition skips neither, unless it is one the checks prove the release over, meaning the `packs.json` on that commit, the `data/` its tars were packed from, or the checkout itself. A failed install of the site's packages, a failed check, and a differing part each read as `refused` in turn. The plan closes on one line, `X can publish`, or `X blocked by:` followed by everything refused above it, on which it exits 1. A dry run that passes records its proof, so the dry run of step 3 below and the roll itself each skip it over the same inputs, as The Proof's Records below sets out. The task sends nothing. With no `--closing` or `--opening` given, it drafts the released milestone's notes from its merged pull requests, and the next milestone's description from the open issues, under `.cache/roll/<title>/`, and shows each beneath the plan.

2. Rewrite each draft into five or six themes. A draft opens on one line saying what the release is, then the Tidings header over a bullet for each pull request or issue, outside the labels `.github/release.yml` files under `🦞 Fixes` and `⛵ Tooling`, so the drafted bullets are the material the themes are written from. The Tidings header carries five or six bullets, each a theme naming a major change a reader would notice (*a page, a data source entering the pipeline, an analysis step*) and written as a sentence in the voice of `.claude/rules/writing-style.md`, with related changes merged into one and small pages dropped. `--closing` and `--opening` name another file in place of a draft.

3. Run the same command again, and set the plan it prints and both descriptions before the user in the approval modal. The task refuses a description that fails `drafts:lint` or holds no text, because an empty description sent to GitHub blanks the milestone's. On every run after the one that drafted a description, it also refuses one whose Tidings header carries more than six bullets, or fewer than five where the milestone holds five or more changes outside the labels `.github/release.yml` files under `🦞 Fixes` and `⛵ Tooling`, naming the file and the count. A roll into a major or a patch release adds `--next <title>` to this run, the next, and any run finishing one that stopped partway (*`--next 1.0` after `0.5`, `--next 1.0.1` after `1.0`*), so the plan names that milestone. The title takes a major and a minor version or one with a patch as well, and a patch of zero is left out of the milestone it opens (*`--next 1.0.0` opens `1.0`*), so each release ships from one milestone title. The task refuses a title of any other form and one naming no later version than the released milestone's.

4. Once the user approves, run it without `--dry-run` from the checkout whose `mise run data:pack` wrote the `packs.json` on `main`'s head, switched to that commit with no change (*`git switch --detach origin/main`*), since the checks read the data that checkout holds and `gha:attach` reads each pinned file from `.cache/releases/`, which every worktree of the clone shares beside its git directory, as Packing the Tars below sets out. The roll reads `main` off `origin`, watches the runs on its head through `gh run watch` while the checks run, and names each step as it goes, printing on standard error how long each stage took and, beside one taking over a minute, why. Keep that worktree until the release is published, because `/cleanup` removes its `data/` with it, and a checkout holding other files fails the preflight's `data/` condition.

### The Roll Step by Step

1. Reads, through `Shipment` in `.mise/tasks/gha/roll.py`, every open milestone, the one of the lowest version as the released one (*`0.4`*), and the draft carrying its version (*`0.4.0`*), the one lookup `gha:attach` reads as well
2. Where the draft is unpublished, fetches `main` from `origin` and records the commit it heads
3. Checks each condition The Preflight below names, and stops before it waits on anything where one is refused
4. Watches each run of `🌊 Draft` and `🌊 Pages` on the commit that has not finished through `gh run watch --exit-status`, as `Runs.watch` reads them, while it installs the site's locked packages in the checkout through `mise run site:install`, which the snapshot check skips as a dependency, then runs there, all at once, every check `mise run site:replay` runs, `data:compare --check` and `data:measure --check` among them, each with a Hamilton cache of its own in an empty scratch folder, so every step is computed again and compared with the tables the commit ships, and stages again 8 parts of each SWOT fetch the samples table holds, drawn at random from those `staged.json` does not hold under their present digests, then from the rest, into a scratch folder, comparing each with the part `data/` keeps, as `Matching` reads them. It skips the install, the checks, and the parts where a recorded proof read the same inputs, as The Proof's Records below sets out
5. Stops before anything reaches the draft where the install of the site's packages fails, naming its command, where a check fails, naming each line it printed, which names each gauge whose readings differ from the pins, or where a part staged again differs, naming each, then stops where a run on the commit failed, has not run, or has not finished, as the runs read once each watched run ended, where the latest `🌊 CI` on `main` has not passed, or where `main` heads another commit once the checks end
6. Runs `mise run --yes gha:attach`, which puts the files `packs.json` on that commit pins and the site built from it on the draft, as The Files Step below sets out
7. Reads the draft again and checks that it carries every pinned file, each one's `state` reading `uploaded` under the digest `packs.json` pins, and `site.tar` whole, with no file of a tar the record leaves out, as `Shipment.differing` reads them, naming each file that differs, then fetches `main` again and checks that it still heads the recorded commit
8. Publishes the draft at the recorded commit in one call, `gh release edit <tag> --draft=false --target <sha>`, which writes the tag there, then removes from `.cache/releases/` each file that neither the `packs.json` on that commit, nor that of a tag a replay keeps under the `.cache/replay/` of the checkout the roll runs in, nor the one in the working tree of any worktree of the clone, nor the one `origin/main` holds as the roll last fetched it pins, as `Packs.prune` sets out
9. Runs `🌊 Pages` on `main` on every run, with the published release as its `published` input, which deploys the site again so each stamp naming that release links its tag page
10. Opens the next minor release's milestone (*`0.5`*), or the one `--next` names ahead of a major or a patch release (*`1.0` after `0.5`, `1.0.1` after `1.0`*), with no due date
11. Moves every open issue and pull request into it by number, those still in the released milestone among them, each named on the plan's move line
12. Closes the released milestone, which does not close on its own even at 100% completion

A run that stopped partway finishes on the next one, which skips each step the earlier run took rather than sending it again, so a run whose draft is already published skips the wait and the files and goes straight to the deploy and the milestones. The deploy runs again on each run, so one whose dispatch failed reaches the site on the next.

### The Proof's Records

A dry run or a roll whose proof passes writes two records under the `.cache/roll/` of the checkout it runs in before `gha:attach` sends any file, so a roll that stops in the files step or after it leaves both for its rerun:

| **Record** | **Holds** |
|---|---|
| `.cache/roll/<title>/proof.json` | *The commit the checkout heads, the fingerprint of the files under `data/` each pinned tar was packed from, the SHA-256 of `uv.lock`, `bun.lock`, and `.mise/mise.lock`, what each check found, that no part staged again differed, and when the proof ended* |
| `.cache/roll/staged.json` | *Each part of the samples table a passing proof staged again, beside the digests its fetch gives it and the digest of the sampling it was checked under* |

- A run whose commit, `data/` files, and lockfiles all read as `proof.json` holds them skips the install, the checks, and the staging and prints `ready: <commit> was proved at <time>`, while every condition of The Preflight, the watch on the runs, and each refusal past the checks stay as they are
- A run over any other input, or with no record that reads, proves the release whole, names each input that differs where a record reads, and removes `proof.json` before the checks start, so a proof that fails leaves none and one that passes writes it again
- The 8 parts of each fetch are drawn from those `staged.json` does not hold under their present digests, then from the rest until there are 8. A passing proof adds its parts to the record, across releases, and one that fails leaves the record as it was

### The Preflight

The roll checks, within seconds and before it waits on anything, each condition a later step needs, each refusal of `gha:attach` among them, prints a line for each, and refuses where any does not hold, naming the command that settles each:

| **Condition** | **Command That Settles It** |
|---|---|
| The commit `main` heads holds a `packs.json` | *`mise run data:update -- --issue <N>` from the worktree of an open issue, then merge the pull request holding the `packs.json` its pack wrote* |
| `.cache/releases/` keeps each file that `packs.json` pins and the draft lacks | *`mise run data:pack` from a checkout of that commit on the machine holding the data it was packed from* |
| `data/` holds the files each tar that `packs.json` pins was packed from, its `Packed` record in `data/packs/` reading as `tidemark pack` would write it now and each piece hashing to its pin | *Run the roll from the checkout whose `mise run data:pack` wrote that `packs.json`, once it heads `main`* |
| The checkout heads that commit and `git status` lists no change | *`git switch --detach origin/main` in that checkout, with no change left in it* |
| `src/tidemark/site/citations/tables/licenses.toml` lists the terms of each source the site holds | *List the terms there, or take the source's data out of the site and its entry out of that file* |
| `🌊 Draft` and `🌊 Pages` each ran on that commit and neither failed, one still in progress reading `waiting` | *`gh run rerun` on a run that failed, a fix merged to `main`, or `gh workflow run` on the workflow that has not run there* |
| The latest `🌊 CI` on `main` passed | *`gh workflow run ci.yml --ref main`, or nothing beyond the wait where it is in progress* |
| A successful `🌊 Pages` run on that commit keeps its site, read as GitHub lists its `github-pages` artifact, a site still being built reading `waiting` | *`gh workflow run pages.yml --ref main`* |
| Each milestone description passes `drafts:lint`, holds text, and keeps its Tidings bullets within the bounds step 3 of Release Day sets out, one this run drafted reading `review` | *Rewrite the file the line names* |

A published draft skips every check but the last, since the run goes straight to the deploy and the milestones. `tidemark update` prints the same plan before it offers the roll.

### The Files Step

1. Refuses where the site holds a source whose terms `src/tidemark/site/citations/tables/licenses.toml` does not list, before it sends anything
2. Reads the draft through `Shipment` as the roll does, refusing a release that is already published
3. Fetches `main` from `origin` and reads the `packs.json` its head holds through `Packs.at`, refusing a commit holding none
4. Refuses, naming each, where `.cache/releases/` lacks a pinned file the draft does not carry under its digest, before the draft changes
5. Downloads as `site.tar` the `github-pages` artifact of the newest successful `🌊 Pages` run on that commit that keeps it, as `BuiltSite.read` finds it, refusing before the draft changes where no run kept its site
6. Deletes through `gh release delete-asset` each file of a tar the draft carries that `packs.json` does not pin, such as a piece past a piece count that shrank, as `Packs.stale` names them
7. Uploads each pinned file the draft does not carry under its digest, as `Packs.differing` names them, linked under its own name out of `.cache/releases/`, beside `site.tar`, so a file listing another digest or none, or in another state, is replaced, and a file the draft already carries whole stays. Four `gh release upload --clobber` processes run at once over HTTP/1.1, each taking about a quarter of the bytes, as `Upload.shares` splits the files
8. Where a process fails, waits a jittered backoff, reads the draft again, trying again where the read itself fails, and uploads only the files the draft still lacks under their digest, `site.tar` under the digest of the downloaded copy, stopping after the tenth attempt or where the release is no longer the draft

It records nothing on the draft beyond those files and the site, meaning no stamp asset, no label, and no text in the body beyond the line `gha:cut` opens the notes on, which names `tidemark replay <version>`. The draft's target stays `main` as `🌊 Draft` sets it until the roll publishes the draft at the commit it read, as Main's Commit below sets out.

### The Refusals

Every refusal stops the run before the write it guards. Where one names the command to run again, the roll's is the exact `gha:roll` command the run was given, with the files and the next milestone spelled out, run with `--yes` ahead of the task name from a session.

| **Refusal Opens On** | **Printed By** | **What to Do, Then Run Again** |
|---|---|---|
| `--next X is not a major and a minor version` or `names no later version` | `gha:roll` | *Name a title such as `1.0` or `1.0.1` past the released milestone* |
| `No milestone is open` | `gha:roll`, `gha:attach` | *Open the milestone the release ships from* |
| `No release carries X` | `gha:roll`, `gha:attach` | *Let the bump's merge fire `🌊 Draft`, or run it under Actions → 🌊 Draft → Run workflow* |
| `Drafted X` | `gha:roll` | *Rewrite the description file the line names* |
| `Each refused line above names a condition`, or `X blocked by:` in a dry run | `gha:roll` | *Run the command beside each `refused` line* |
| `X is published` | `gha:attach` | *Nothing, since the release is out and the next draft takes the files on the next release day* |
| `X is no longer the draft` | `gha:attach` | *Nothing where the roll published it, or close the earlier milestone opened meanwhile* |
| `X pins no release files in packs.json` | `gha:attach` | *Run `mise run data:update -- --issue <N>` from the worktree of an open issue, then merge the pull request holding the `packs.json` its pack wrote* |
| `.cache/releases/ lacks X, which packs.json on Y pins` | `gha:attach` | *Run `mise run data:pack` from a checkout of `Y` on the machine holding the data it was packed from* |
| `no run of 🌊 Pages on X kept its site` | `gha:attach` | *Run `gh workflow run pages.yml --ref main`, then run the task again once it passes* |
| `site.tar holds X, whose terms src/tidemark/site/citations/tables/licenses.toml does not list` | `gha:attach` | *List the terms in `src/tidemark/site/citations/tables/licenses.toml`, or take the source's data out of the site and its entry out of `src/tidemark/site/citations/tables/licenses.toml`* |
| `X failed on Y` | `gha:roll` | *Rerun the run it names with `gh run rerun`, or merge a fix to `main`* |
| `X in progress on Y` | `gha:roll` | *Nothing beyond the rerun once the run it names finishes* |
| `X has not run on Y` | `gha:roll` | *Run `gh workflow run` on the workflow it names with `--ref main`* |
| `the latest 🌊 CI on main X` | `gha:roll` | *Run `gh workflow run ci.yml --ref main`, or rerun the failed run, and wait for it to pass* |
| `main moved from X to Y` | `gha:roll` | *Nothing beyond the rerun, which reads the new head and the files its `packs.json` pins* |
| `X failed`, naming a check, or `X staged again differ from the samples files data/ keeps` | `gha:roll` | *Read the lines each check printed above. Where the tables differ, run `mise run data:update -- --issue <N>` from the worktree of an open issue, which rebuilds the tables from the readings the sources now serve and pins them again, then merge the pull request holding what it writes. Otherwise merge a fix to `main`* |
| `mise run gha:attach failed` | `gha:roll` | *Read attach's own refusal above it* |
| `mise run site:install failed in this checkout` | `gha:roll` | *Run `mise run site:install` in that checkout until it passes* |
| `X was published while the files went up` | `gha:roll` | *Nothing beyond the roll's rerun, which skips the files and rolls the milestones over* |
| `X and packs.json on Y differ in Z` | `gha:roll` | *Nothing beyond the rerun, whose attach replaces each file that differs* |

### Updating the Data

A new SWOT cycle, a gauge's new readings, or a revised pass reach a release only once `packs.json` on `main` pins the tars holding them, and can move the shipped tables as well. `tidemark update`, which `mise run data:update -- --issue <N>` runs, takes that whole path for the open issue it serves, from that issue's clean worktree on a machine holding The One-Time Logins below, and it is the check that the data and the tables a commit holds match what the sources serve, so a release follows an update run on the commit it publishes:

1. Confirms that the issue is open and that the run starts in its worktree, `worktrees/<N>-<slug>` on the `<N>/<slug>` branch `gh issue develop` links to it or the open pull request closing it comes from, since GitHub lists no linked branch once a pull request opens from it, refusing before any fetch otherwise, so no update commits in `worktrees/main`, then each login and that the checkout holds nothing uncommitted, naming the login task for one that is missing
2. Runs every fetch in the waves `Pack.fetch_all` writes, every one at once but the SWOT fetches, which run after them one at a time so two worker pools never hold memory together, and a fetch that fails leaves the rest to finish
3. Runs the check of each record `Rebuild` names in turn, the station catalog first, and rebuilds each record whose check fails before checking the next
4. Packs again each tar whose files changed and pins every file a release carries in `packs.json` through `mise run data:pack`, as Packing the Tars below sets out, then restores through `Packs.keeping` the pin the starting commit holds for each tar a failed fetch fills
5. Where a record was rebuilt, renders the page regions through `mise run docs:render`, and runs `mise run py:affected` and `mise run site:affected` over the tables that changed, and where a test fails, records again the values the tests marked `data` pin, then stops where a test still fails
6. Commits what changed on the issue's branch and pushes it, commenting on the open pull request closing the issue, found by the issues `gh` lists each pull request closing, or opening a draft titled `[<N>] <issue title>` that closes it, with the issue's labels and milestone, where no CI runs until the pull request is marked ready, or, where nothing changed, every fetch passed, and the checkout is `main`'s head, offers the roll below the plan its dry run prints

Each question offers a default, which `--yes` takes without asking, and under `--yes` the roll is never offered, so `mise run data:update -- --issue <N> --yes` carries every change to the pull request unattended. The run records each step it finishes under `.cache/update/`, so a rerun from the same commit after an interruption carries on past them over the files the stopped run left uncommitted. It ends on one report, exiting 0 where nothing changed, 3 where it lists the files that changed, and 1 where it names a fetch that failed or the step that stopped it, each beside the command that runs it again. The pull request lists each fetch that failed and the diff of each value the data tests recorded again.

### The One-Time Logins

The fetches `tidemark update` runs read each login below on the machine running it, beside the `gh` login every release write already needs, which is the one login the roll reads.

| **Login** | **Saved By** | **Read By** |
|---|---|---|
| GitHub | `gh auth login`, holding the `repo` scope | *Every read and write the roll and attach send, and every seed* |
| NASA Earthdata | `mise run data:login:earthdata` | *The SWOT Level 2 fetch* |
| AVISO+ | `mise run data:login:aviso` | *The SWOT Level 3 fetch, for each pass no release carries* |
| USGS | `mise run data:login:usgs`, optional | *The USGS gauges' fetch, whose key raises the hourly limit a `--refresh` of every whole record would otherwise spend* |

osmdata, NOAA's CO-OPS, the NERACOOS ERDDAP, PROJ's CDN, and NGL's server take no login.

### Attaching Between Releases

`mise run --yes gha:attach` runs the files step alone, once the user approves it, from any checkout of `main` on the machine the roll needs. It puts the files `packs.json` on `main`'s head pins and the site on the draft and records nothing else, so a run after an update's pull request merges surfaces a failing upload early, and the roll on release day runs it again in any case.

## The Release's Data

Each release spans one Zstandard tar for each source the analysis or a page reads, so a release's results stay paired with the readings behind them and a fresh clone seeds from the newest release carrying them before it asks any source for its readings. A release packs everything a fetch writes that a drawing on the site or a later analysis could read, and leaves out only what a fetch writes again from the packed files or what is not the project's to share.

### The Tars

| **Tar** | **Holds** | **Fetched By** |
|---|---|---|
| `catalog.tar.zst` | *The answers the NERACOOS ERDDAP, NOAA's services, and the USGS gave the last catalog rebuild, beside their `manifest.json` and the `answers.json` index* | `mise run data:catalog -- --check` |
| `coast.tar.zst` | *The cut of the OpenStreetMap coastline beside the `manifest.json` recording the day of the OpenStreetMap data osmdata derived it from* | `mise run data:fetch:coast` |
| `coops.tar.zst` | *Each NOAA station's `manifest.json`, its months, its recorded monthly means, and its `revisions.json`* | `mise run data:fetch:gauges` |
| `coops-predictions.tar.zst` | *Each station's `manifest.json` and years of NOAA's predicted tide a head reads, leaving the EC2015 database local* | `mise run data:fetch:tides` |
| `erddap.tar.zst` | *Each gauge's `manifest.json`, ranges, and `revisions.json` the NERACOOS ERDDAP serves* | `mise run data:fetch:gauges` |
| `geoid.tar.zst` | *The GEOID18 grid beside its `manifest.json`* | `mise run data:fetch:geoid` |
| `gnss.tar.zst` | *NGL's table of MIDAS velocities beside the `manifest.json` recording the day NGL wrote it* | `mise run data:fetch:gnss --refresh` |
| `swot-expert.tar.zst`, `swot-expert-012.tar.zst` | *The Level 2 Expert file's `manifest.json` and its `revisions.json`, beside one tar for each cycle holding every part of that cycle's passes* | `mise run data:fetch:swot --yes` |
| `swot-unsmoothed.tar.zst`, `swot-unsmoothed-012.tar.zst` | *The Level 2 Unsmoothed file's `manifest.json` and its `revisions.json`, beside one tar for each cycle holding every part of that cycle's passes, each in numbered pieces where it is large* | `mise run data:fetch:swot --yes` |
| `swot-l3-unsmoothed.tar.zst`, `swot-l3-unsmoothed-012.tar.zst` | *The Level 3 Unsmoothed file's `manifest.json` and its `revisions.json`, beside one tar for each cycle holding every part of that cycle's passes, cut through AVISO's DAP2 service and holding what `tidemark pack` adds, each in numbered pieces where it is large* | `mise run data:fetch:swot l3 --yes` |
| `usgs.tar.zst` | *Each USGS gauge's `manifest.json`, ranges, and `revisions.json`* | `mise run data:fetch:gauges` |

- `Pack` in `tidemark.sources.storage.releases` declares each source's files, the name of its own tar, the command that fetches its files, and what one file counts as, and each record that fetches a source declares the `Pack` its files travel in and the `Credit` naming how the fetch cut them, which `holders` in `tidemark.tooling.cli.pack` gathers
- `tidemark fetch swot l3` adds what `AvisoSubset.added` names to each Level 3 part it keeps, and `tidemark pack` adds it to any part still lacking it ahead of packing, leaving every variable and `manifest.json` as the fetch wrote them, so each part is a Value-Added Product, and fails on a tar reading back with a part lacking them, per `swot-data.md` → The AVISO License
- `mise run data:pack -- --release <tag>` writes the Level 3 tar an earlier release carries into `.cache/repacked/<tag>/` as that modified product, keeping the tar's manifest, so the tag's own code reads it as before, and `mise run data:downloads` prints how many times GitHub has served each release's Level 3 tar
- A release also carries `site.tar`, the site `🌊 Pages` deployed for the commit the release is published at, which `Release.site` in `tidemark.sources.storage.releases` names and `mise run site:replay` compares a rebuild with
- A `revisions.json` travels in a tar wherever a fetch has written one, as Revisions Between Releases below sets out

### Left Out of Every Tar

| **Left Out** | **Because** |
|---|---|
| *The SWOT samples table in `data/swot/samples/`* | Every SWOT fetch and every run reads a part's samples into the folder wherever its file is missing or records another digest of the part, so a seeded clone fills it, and the samples are the larger part of what `data/swot/` holds |
| *`data/swot/digests.json`* | It holds the SHA-256 of each part the shares under `--only parts` hashed on one machine, which a clone takes from its own parts |
| *`data/provided/`* | It holds the stakeholder's files, which reach a clone by hand rather than through a fetch and are not the project's to share onward |
| *`data/runs/`* | It holds the record of each run, which `tidemark run` computes again from the inputs the tars carry |
| *`data/packs/`* | It holds the tars themselves, beside the record of what each was packed from |
| *The station catalog, the pass schedule, and the example passes* | They are tracked in git, the catalog and the schedule as tables the package ships and the passes as the files the site draws |

### The Reach

Each SWOT file keeps every pass within a reach of a gauge, the defaults `reach_m` and `unsmoothed_reach_m` hold in `tidemark.analysis.pipeline.config`. The 2 km files keep 50 km, the radius Vega-Gimenez and colleagues kept after testing radii out to 100 km, and the 250 meter Unsmoothed files keep 10 km, the farthest any reading of them takes a sample from. The tars therefore carry every sample a search radius up to its file's reach reads, and `reach_m` stays at 50 km, since a narrower one would shrink the 2 km tars only by changing what the analysis can read.

### The Credits

`src/tidemark/site/citations/tables/licenses.toml` declares each license and each source's terms, read through `Licensing` in `tidemark.site.citations.licenses`. A release carries its credits in one file, the `NOTICE.md` that `tidemark pack` writes beside the tars and `packs.json` pins, so no tar holds a credits file of its own. It holds a section for every source whose terms are established and for every license, then one for each tar, in the order of the tars' names, headed by the tar's name above how the fetch cut its files, from the `Credit` the record fetching it declares. Each source's section sets who produced the data, the citation in `src/tidemark/site/citations/tables/references.bib`, the acknowledgment the terms ask, and each passage of the terms a copy shared onward keeps, quoted beneath the address the terms sit at. `docs:render` writes the Credits section of `docs/pages/data/index.md`, which sets every source's notice in `site.tar`, and `docs/public/CREDITS.md`, which sets every license's. `tidemark pack` refuses a tar holding a source with no terms, and `gha:attach` refuses `site.tar` the same way, before anything is fetched or sent.

| **Tar** | **Terms Read At** | **Credited As** |
|---|---|---|
| `catalog.tar.zst` | *The terms `erddap.tar.zst`, `coops.tar.zst`, and `usgs.tar.zst` read, beside those of the NGS Data Explorer and VDatum* | As each of those sources is, one heading naming them above a section apiece |
| `coast.tar.zst` | *OpenStreetMap's copyright page* | The Open Database License, as © OpenStreetMap contributors, with osmdata as the source |
| `coops.tar.zst` | *The NOAA CO-OPS disclaimers page* | NOS's request for attribution, beside CO-OPS's caution on preliminary readings |
| `coops-predictions.tar.zst` | *The NOAA CO-OPS disclaimers page* | NOS's request for attribution |
| `erddap.tar.zst` | *The license each NERACOOS gauge dataset declares* | Free use and redistribution, not for legal use |
| `geoid.tar.zst` | *PROJ's README for the grids it converted from NOAA's* | Public domain, produced by NGS |
| `gnss.tar.zst` | *NGL's home page* | The citation NGL requests for its data products, quoted from its terms |
| `swot-expert.tar.zst`, `swot-unsmoothed.tar.zst` | *NASA's data use policy* | CC0 with the product's citation and DOI |
| `swot-l3-unsmoothed.tar.zst` | *The AVISO License* | The four items §3.1 requires, each modification among them, beside §3.2 quoted unmodified and the coastline's Open Database License |
| `usgs.tar.zst` | *USGS's copyrights and credits policy* | Public domain with credit requested, beside USGS's caution on provisional readings |

### Packing the Tars

- `tidemark pack` packs each file under its path below `data/`, in the order of those paths, with no time, owner, or group of its own and mode `0o644`, at zstd level 10 with long-distance matching over a 2^27-byte window, its frame closing on the checksum of its content, so the same files always pack into the same bytes and a seed detects a tar joined from two packs
- A tar reaching the 2 GiB GitHub allows a [release file](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) is written across numbered pieces, `swot-unsmoothed.tar.zst.1` and on, each filled to that size before the next opens, which is what lets `Tar.held` tell a whole set in `data/packs/` from one cut short
- Beside each tar, once the tar is whole, `tidemark pack` writes `Packed` from `tidemark.sources.storage.releases` as the JSON file `Tar.packed` names (*`coops.json`*, *`swot-unsmoothed-012.json`*), holding the fingerprint of the files it holds of each record under the record's directory below `data/`, with no manifest for a cycle's tar, so a pass arriving in one cycle writes that cycle's tar alone
- The next pack keeps a tar whose record reads the same and whose files `Tar.held` reads as whole, writes every other tar again, and removes every other file an earlier pack left in `data/packs/`, so a tar is written again only where its data changed and a piece past a shrinking count never reaches an upload
- Once every tar is whole, `tidemark pack` writes `NOTICE.md`, then pins each tar or piece and `NOTICE.md` in the tracked `packs.json` beside `parts.json`, as `Packs` in `tidemark.sources.storage.releases` records them, each under the SHA-256 digest and the size GitHub lists for an uploaded file, beside the digest of the `parts.json` the pack ran beside. A tar or piece a published release already carries under the same name and digest is pinned to the first such release, whereas `NOTICE.md` stays with the release it ships in, so `gha:attach` uploads only the rest and a release's data can span several releases, which is why no published release is ever deleted. The pack links each pinned file into `.cache/releases/` under its digest, where `gha:attach` uploads it from. That folder sits beside the git directory every worktree of the clone shares, the project folder above `.bare/` in a bare clone and the checkout itself in a plain one, as `Release.cache` resolves it, so a merged update's files outlive its worktree, and a pinned file the shared folder lacks is read in place from the `.cache/releases/` of any worktree holding it, as `Release.kept` finds it
- `mise run data:pack -- --check`, which the `🤿 Suite` row of `🌊 CI` runs, fails where the `parts.json` the package ships hashes otherwise than the digest `packs.json` records, so a commit whose tables moved without a pack never reaches a release, and it reads no data and downloads nothing

### Seeding a Clone

Where a fetch lacks something a release could hold, and except under `--refresh`, it first reads, through `gh release list` and then `gh release view` on each tag newest first, the newest release the repository has published that carries the tar it seeds from, passing over a release that carries none, as one published from the browser does, so such a release never forces a fetch from nothing, and over a release later than the package's version, so a checkout of a tag from 1.2.0 on reads the tar of its own release.

- A NOAA station takes each month it lacks wherever it holds no month, records another request, or is still operated with its newest reading from before the release was published, and the gauges the NERACOOS ERDDAP serves, whose whole series fetch in under a minute, stay out of the seed while their tar keeps each release paired with its readings
- A USGS gauge takes each range it lacks wherever it holds none or records another request, once the fetch has read its monitoring location, and a rerun then asks the USGS Water Data API only for the readings modified since the newest modification the release holds, since fetching a whole record sends the API many requests against its hourly limit on requests without a key
- A SWOT file takes the part of each pass it lacks that began before the release was published, wherever its directory holds nothing yet or records the same fetch, and the Level 3 seed reads the release alone, needing no AVISO+ login
- A NOAA station, a USGS gauge, and a SWOT file each add to their `revisions.json` every replacement the release's records that theirs lacks, and a SWOT file takes no part the listed file of its pass revises, as a release packed before AVISO reprocessed the pass holds
- The OpenStreetMap coastline, the GEOID18 grid, and NGL's table are each taken where their directory does not keep the file, wherever the release's `manifest.json` records a cut from the same address to the same box, the same grid, or a table from the same address
- Under `--release`, a fetch of the SWOT files or the NOAA stations seeds from the one release a tag or a day names and fetches nothing, a Level 3 tar recording another manifest taking the place of its directory whole, whereas the ERDDAP and USGS gauges stay out of that seed for the reason **[`tidemark fetch gauges`](https://tidemark.fyi/reproduce/commands#tidemark-fetch-gauges)** gives
- The seed takes each tar the release spans, from whichever release its `packs.json` names, and each of its pieces once the one before is read, from `.cache/releases/`, downloading there what that folder lacks and checking each against the SHA-256 digest GitHub lists for it, reads them as one stream into a staging directory under `data/`, and moves each file into place with one rename, so a fetch stopped partway leaves nothing half written. The seed removes from `.cache/releases/` only a piece that no longer reads as its listed digest, so the next seed downloads it again, and only `gha:roll` prunes the folder, once it has fetched `main` and published the release, as Release Day sets out, so the folder grows between releases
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
- `mise run data:update -- --issue <N> --refresh` carries a revision these checks miss into the next release, such as a NOAA correction to a reading's flags that leaves its month's verified mean as it was, or a correction a source announces, by running every fetch under `--refresh`, which seeds from no release and asks the source for every file again, carrying the revision into the data with no entry, since only what the checks show enters the record

### Main's Commit

`🌊 Draft` cuts the draft with `main` as the place its tag will be written, and the roll publishes it with `--target` naming the commit it recorded, so the tag points at the commit whose `packs.json` pinned the files the release carries. The roll reads `main`'s head before it waits, attach reads the `packs.json` that head holds, and the roll reads the head again right before it publishes, publishing nothing where a merge landed in between.

## Placing an Issue in the Open Milestone

An issue or a pull request opened without a milestone, such as one filed in the browser, joins the open milestone when the user approves `mise run --yes gha:place`, after `-- --dry-run` has printed each one the run would place.

## GitHub's Draft Semantics

| **Flag** | **Effect** |
|---|---|
| `--draft` | Creates no tag, which lands only when the draft is published, so until then the Release URL takes the `releases/tag/untagged-<sha>` form, and GitHub regenerates that slug when the draft is edited, leaving the Releases page as the stable way to the draft |
| `--generate-notes` | Runs at draft creation, populating the body with the PR list categorized through `.github/release.yml` immediately, so every PR merged since the last release sorts under its label's category in the file's priority order, a PR with two labels files under the earlier category, and an unlabeled PR lands under *Other*, which is the cue to label it before publishing |
| `--target` | Names the branch or commit the tag is created from, so passing `main` writes the tag at whatever `main` holds when the draft is published rather than at the commit the draft was made from |

## Milestones

An issue or a pull request joins a closed milestone by number (*`gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<M>`*), since the `--milestone` title lookup on `gh issue edit` and `gh pr create` resolves against open milestones only.
