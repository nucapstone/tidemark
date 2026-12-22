# The Sandbox

A release of ***Tidemark*** carries the data its visuals were drawn from and the site its build deployed, so a reader can take one release, rebuild its site from its own code and data, and compare the two file by file. This page holds every visual on the site that reads data, beside each file it reads, the commit the site's build read, and the release whose data feeds each file. Only a replay's own rebuild of this page adds what the replay found for each.

## The Cabinet

Each part of the site keeps its visuals in a drawer of its own, and lifting a visual onto the glass draws it live, as it draws on its own page. The site's build reads each visual's data from the modules that draw it, meaning the files `docs:render` writes from a table the package ships. A visual a change adds joins its drawer on its own, a newly rendered file needing its `Document` to name the command and the tables behind it, and the visual's card holding only its frame until `DRAWN` registers a drawing. A visual reading none of those files, such as the palette or the analysis graph, stays out of the cabinet.

Each visual on the glass has an address of its own beneath this page's, which opens the cabinet with that visual lifted, so lifting a visual puts its address in the bar. A link to that address unfurls in a chat as the visual's own card, its drawing in the night beside the Earth at dawn over the Gulf of Maine, under its name and the stamp the site sets beneath it, drawn when the site is built from the same data the visual reads. The land beyond the gulf on each card comes from Natural Earth[^naturalearth2022], and the depths the Two Filters card engraves from NOAA's ETOPO1[^ngdc2009].

<!-- tidemark-offer -->

The coastline this page reads is a derivative database under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), and [`tidemark fetch coast`](/reproduce/commands.md#tidemark-fetch-coast) makes a free copy of the cut.

<!-- /tidemark-offer -->

## Beneath Each Visual

Every visual on the site that reads data carries a benchmark disk on the line beneath it, beside the short commit its build read, whereas a visual reading none, such as the palette or the analysis graph, stands without one. Resting the pointer on the disk, pressing it, or reaching it with the keyboard turns it over and opens the commit, the data file the visual reads at that commit, and the release the commit's version names. The stamp links to the release on GitHub if the tracked `releases.json` lists that exact version. Otherwise it marks the version as unreleased and links to the milestone's issues. A visual reading several files names that one release once, since its snapshot carries them all.

## Replaying a Release

Run `tidemark replay <tag>` from a current checkout. Replay, fetch, and pack read the tag's `data.toml` or, for tags through 1.5.0, the corresponding archive entry in the current checkout. Each entry pins one OCI manifest by digest. The `published` field records whether the archived site showed its own version as published.

Use `tidemark replay <tag> --from-oci --check` to require a snapshot. If the snapshot or a required layer is missing, the seed fails. The staged OCI manifest must match the tag's digest. The site used for comparison remains a separate release artifact. To work offline, supply `--from DIRECTORY` with the layout and a matching `site.tar` or `site-index.json`. Only the tar or an unpacked `site/` supplies coverage and test results. The `--only site` scope skips data and cannot be combined with `--from-oci`.

1. Seeds the clone from the pinned snapshot while it installs the tag's dependencies. A later replay can reuse the unpacked files for the same digest
2. Updates the samples with `tidemark run samples` where the release supports it. If that fails, no check starts. Replay runs the release's schedule, catalog, comparison, measurement, and site checks where available. In 1.3.0, comparison and measurement run in sequence because they share an analysis cache
3. Builds the tag's site and compares it with the release's `site.tar` file by file, naming each file that differs and each visual it feeds
4. Writes what it found to `replay.json` beside the rebuild, which this page reads, prints a line stating whether every check passed, naming each that failed and counting the files that differ while feeding no visual, and serves the release's site and the rebuild side by side on ports 4173 and 4174, or neither where another process holds either port, naming the port and that process. With `--check` it checks the two ports and exits instead of serving, exiting 1 where a check failed and 75 where a port is taken

### Reading the Checks

The command output and original pass or fail result stay in `checks.json`. For the comparison and measurement tables from 1.3.0 onward, `verification.json` also records the original exit code, rule version, SHA-256 digest, and largest absolute difference in each changed measurement. A site replay includes this record in `replay.json`. The command and site report the same verdict.

Replay pairs rows by the release's declared keys. A table without a key must contain exactly the same rows, including repeats. A missing row, changed label, or different sample count fails verification. Only the continuous quantities named in `replay-rules.toml` have numerical limits. For example, a water level may differ by at most 0.0000001 m, a thousandth of the 0.1 mm reported precision. Missing inputs, incomplete calculations, and changes to the site checks have no numerical allowance.

The 1.3.0 comparison and measurement checks make one documented exception, for nine satellite observations near the shore that Linux and macOS treat differently. Both checks use an observation only if it falls on the water side of the coastline. To find that side, the release works out which way the nearest stretch of coast faces, and on very short stretches this arithmetic loses so much precision that the two systems can reach opposite answers. A more stable form of the same arithmetic gives each of the nine the same distance from the coast on both systems, matching a 55-digit reference calculation to within a nanometer.

Each observation is identified below by its gauge, its SWOT product level, and the satellite's cycle and pass numbers.

<details>
<summary>Each observation the two systems treat differently as a table</summary>

| **Gauge** | **Level** | **Cycle** | **Pass** | **Used On** |
|---|---:|---:|---:|---|
| Fort Popham, Phippsburg | 2 | 50 | 313 | macOS only |
| Chebeague Island | 2 | 14 | 313 | macOS only |
| East Boothbay | 2 | 41 | 313 | macOS only |
| East Boothbay | 2 | 48 | 313 | macOS only |
| East Boothbay | 3 | 42 | 313 | macOS only |
| Kennebunkport | 2 | 58 | 313 | macOS only |
| Port Clyde | 2 | 11 | 313 | macOS only |
| Port Clyde | 3 | 22 | 242 | macOS only |
| NOAA 8418150, Portland | 2 | 4 | 548 | Linux only |

</details>

The distance for the Kennebunkport observation also rounds to 0.999 m instead of 1.000 m. The exception applies only to a replay on Linux of the release's own commit and data, and only where exactly these observations differ across every pass of the comparison and every gauge of the measurement. It allows what follows from them, meaning the recorded values for three passes in the comparison, at East Boothbay, Kennebunkport, and Port Clyde, a change in East Boothbay's root-mean-square difference from 0.1554 m to 0.1555 m, and the recorded rows of the measurement tables. Any other difference in those tables past the numerical limits fails the replay.

### Historical Inputs and Agreement

For 0.1.0 through 1.1.0, the tags have no `parts.json`. The OCI parts layer contains exactly the two bytes `{}` and the notice layer is empty. These placeholders record the absence of a manifest. Verify each original asset's size and SHA-256 before joining numbered pieces in order. Keep each compressed tar intact and record its digest, size, expanded size, and file count. Reassemble the manifest from those descriptors and check its digest against `data.toml`.

| **Tag** | **Inputs and Checks** |
|---|---|
| 0.1.0 | The release has no assets or schedule. Its snapshot contains only metadata. Hamilton loads the Polars validator for the render check. |
| 0.2.0, 0.3.0, 0.4.0 | These releases have no assets. All five schedule tables matched for each tag using 879 passes from the 1.0.0 Expert layer through cycle 56, pass 341. That pass began on September 22, 2026, after the last gauge crossing, and sets the cycle timing. |
| 1.0.0, 1.1.0 | The release tars supply the layers. Replay drops Level 2 passes starting after the last observed look. Both schedule checks passed. |
| 1.2.0 | The release tars and notice accompany the tag's `parts.json`. The archived stamp reads **UNRELEASED**. The catalog, schedule, and snapshot checks passed. |
| 1.3.0 | The snapshot replaces three revised Hohonu series in the release assets with the readings the tag pinned, and leaves out five satellite files the release did not use. |
| 1.4.0 | The tag's `packs.json` identifies the release supplying each asset. |
| 1.5.0 | The snapshot supplements the assets in `packs.json` with NOAA tide predictions. All five data checks passed on macOS. |

The first six tags carry no site archive. For 1.0.0 through 1.2.0, the render checks passed with `TERM=xterm-256color` and `NO_COLOR` unset.

Each site rebuilt from its tag matched the corresponding `site.tar` byte for byte. Before building, replay restores `coverage.json` and `coverage-history.json` from each archive and `suite.json` from 1.4.0 and 1.5.0. Without `suite.json`, those two tags display sample test results. Both archived sites show their own version as unpublished and omit it from the list of available releases.

| **Tag** | **Matching Files** | **Differing Files** |
|---------|-------------------:|--------------------:|
| 1.2.0   |                422 |                   0 |
| 1.3.0   |                629 |                   0 |
| 1.4.0   |                665 |                   0 |
| 1.5.0   |                691 |                   0 |

The 1.3.0 site uses the tables shipped with the tag, and the measurement and comparison checks rebuild those tables from the gauge readings. The release assets hold three Hohonu series revised after the tag pinned them, at the same cutoff times, so the 1.3.0 snapshot holds the pinned readings in their place. The following SHA-256 prefixes identify both versions. The Reproduce overview does not offer to replay this release, because Linux and macOS treat some of its observations differently, [nine of them](#reading-the-checks) in the passes its tables use, and no replay of it from an empty directory has passed on both.

| **Hohonu Gauge** | **Pinned** | **Release Asset** |
|---|---|---|
| Bath | `2b734c0ab84d` | `430eb21f6769` |
| Chebeague Island | `ce0e4444fe6a` | `8f83ef14a8b3` |
| Machias ultrasonic | `43da9e03bf87` | `405114cc146d` |

For 1.5.0, the `coops-predictions` layer holds six-minute tide predictions relative to mean sea level from the [NOAA CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/). It covers 2022 through 2026 at Seavey Island (`8419870`) and Fort Point (`8423898`).

### Replaying the Working Tree

With no tag, `tidemark replay` replays the working tree's changes in a clone over the local store instead, recording its runs under the clone's own `data/runs/`, comparing the rebuild with the newest release that carries a site, and serving the rebuild alone where none does, while the tables and rendered files the working tree tracks stay as they stand.

Either replay skips a step whose outputs are current on a second run, while a run stopped partway through unpacking the release's site unpacks it whole on the next. The clone installs the toolchain and the packages its own lockfiles pin, downloading whatever the caches lack, so a tag pinning versions that `main` does not replays on a fresh machine. The preview cards a tag's build draws stay under `.cache/previews/<tag>/` in the checkout, so a later clone of that tag takes each card from there rather than drawing it again. A replay of the working tree shares the checkout's own `.cache/previews/` instead, and each build drops from the folder only the cards no build sharing it wrote. The deployed site carries no `replay.json`, so its cabinet names no replay.

[^naturalearth2022]: Natural Earth 2022. "Natural Earth 1:10m Physical Vectors: Land, Minor Islands, and Lakes." Version 5.1.1. <https://www.naturalearthdata.com/downloads/10m-physical-vectors/>.

[^ngdc2009]: NOAA National Geophysical Data Center 2009. "ETOPO1 1 Arc-Minute Global Relief Model." *NOAA National Centers for Environmental Information*. <https://doi.org/10.7289/V5C8276M>.
