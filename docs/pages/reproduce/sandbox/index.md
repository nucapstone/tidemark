# The Sandbox

A release of ***Tidemark*** carries the data its visuals were drawn from and the site its build deployed, so a reader can take one release, rebuild its site from its own code and data, and compare the two file by file. This page holds every visual on the site that reads data, beside each file it reads, the commit the site's build read, and the release whose data feeds each file. Only a replay's own rebuild of this page adds what the replay found for each.

## The Cabinet

Each part of the site keeps its visuals in a drawer of its own, and lifting a visual onto the glass draws it live, as it draws on its own page. The site's build reads each visual's data from the modules that draw it, meaning the files `docs:render` writes from a table the package ships. A visual a change adds joins its drawer on its own, a newly rendered file needing its `Document` to name the command and the tables behind it, and the visual's card holding only its frame until `DRAWN` registers a drawing. A visual reading none of those files, such as the palette or the analysis graph, stays out of the cabinet.

Each visual on the glass has an address of its own beneath this page's, which opens the cabinet with that visual lifted, so lifting a visual puts its address in the bar. A link to that address unfurls in a chat as the visual's own card, its drawing in the night beside the Earth at dawn over the Gulf of Maine, under its name and the stamp the site sets beneath it, drawn when the site is built from the same data the visual reads. The land beyond the gulf on each card comes from Natural Earth[^naturalearth2022], and the depths the Two Filters card engraves from NOAA's ETOPO1[^ngdc2009].

<!-- tidemark-offer -->

The coastline this page reads is a derivative database under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), and [`tidemark fetch coast`](/reproduce/commands.md#tidemark-fetch-coast) makes a free copy of the cut.

<!-- /tidemark-offer -->

## Beneath Each Visual

Every visual on the site that reads data carries a benchmark disk on the line beneath it, beside the short commit its build read, whereas a visual reading none, such as the palette or the analysis graph, stands without one. Resting the pointer on the disk, pressing it, or reaching it with the keyboard turns it over and opens the commit, the data file the visual reads at that commit, and the release the commit's version names, whose tars carry the parts or the service responses every file the visual reads is rebuilt from, each linking to GitHub, where it opens for a login that reads the private repository. While `[project].version` carries a `.dev0` suffix, the stamp names that release as unreleased and links the issues of the milestone it ships from. Once `mise bump -- --release` finalizes `[project].version` on the release commit, `🌊 Pages` builds the site once hermetically with each stamp linking the release's tag page, and `mise release` publishes the immutable release from that build without redeploying the site. A visual reading several files names that one release once, since its snapshot carries them all.

## Replaying a Release

Run `tidemark replay <tag>` from a current checkout. The command builds a clone of the named tag. Both replay and `tidemark pack --release <tag>` look first for the tag's own `snapshot.json`, then for its entry in `archived.json` alongside the package manifests. The catalog pins the OCI index and each layer by SHA-256. A pin alone does not establish public availability.

Use `tidemark replay <tag> --from-oci --check` to require a snapshot. If the snapshot or a required layer is missing, the seed fails. A staged `snapshot.json` must match the tag's pin, including every layer descriptor. The site used for comparison remains a separate release artifact. To work offline, supply `--from DIRECTORY` with the layout and a matching `site.tar` or `site-index.json`. Only the tar or an unpacked `site/` supplies coverage and test results. The `--only site` scope skips data and cannot be combined with `--from-oci`.

1. Seeds the clone while it installs the tag's dependencies. A regular replay can use the original release tars if the catalog layers are unavailable or no snapshot exists. A tag's own snapshot takes precedence even if its layers cannot be read. A later replay can reuse the unpacked files for the same digest
2. Brings the samples table up to date inside the clone through `tidemark run samples`, wherever the tag holds `data:measure`, starting no check where that fails and leaving the checks no part of it to stage. It then runs the tag's own `tidemark schedule --check`, `tidemark compare --check`, and `tidemark measure --check`, which rebuild the shipped tables, from exactly the parts and the gauge readings its `parts.json` records where the tag holds one, beside `docs:render --check` and the drawings' snapshots, every check at once, each keeping its own analysis cache under the clone's `.cache/hamilton/` wherever the tag's code reads `HAMILTON_CACHE_DIR`, which no tag through 1.3.0 does
3. Builds the tag's site and compares it with the release's `site.tar` file by file, naming each file that differs and each visual it feeds
4. Writes what it found to `replay.json` beside the rebuild, which this page reads, prints a line stating whether every check passed, naming each that failed and counting the files that differ while feeding no visual, and serves the release's site and the rebuild side by side on ports 4173 and 4174, or neither where another process holds either port, naming the port and that process. With `--check` it checks the two ports and exits instead of serving, exiting 1 where a check failed and 75 where a port is taken

### Historical Inputs and Agreement

For 0.1.0 through 1.1.0, the tags have no `parts.json`. The OCI parts layer contains exactly the two bytes `{}` and the notice layer is empty. These placeholders record the absence of a manifest. Verify each original asset's size and SHA-256 before joining numbered pieces in order. Keep each compressed tar intact and record its digest, size, expanded size, and file count. Reassemble the index from those descriptors and check its digest against the catalog.

| **Tag** | **Inputs and Checks** |
|---|---|
| 0.1.0 | The release has no assets or schedule. Its snapshot contains only metadata. Hamilton loads the Polars validator for the render check. |
| 0.2.0, 0.3.0, 0.4.0 | These releases have no assets. All five schedule tables matched for each tag using 879 passes from the 1.0.0 Expert layer through cycle 56, pass 341. That pass began on September 22, 2026, after the last gauge crossing, and sets the cycle timing. |
| 1.0.0, 1.1.0 | The release tars supply the layers. Replay drops Level 2 passes starting after the last observed look. Both schedule checks passed. |
| 1.2.0 | The release tars and notice accompany the tag's `parts.json`. The archived stamp reads **UNRELEASED**. The catalog, schedule, and snapshot checks passed. |
| 1.3.0 | The archive matches the release asset pins. Three revised Hohonu series still fail the measurement and comparison checks. |
| 1.4.0, 1.5.0 | Each tag's `packs.json` identifies the release supplying each asset. Both archived sites show the version as unpublished and omit it from their lists of available releases. |

The first six tags carry no site archive. For 1.0.0 through 1.2.0, the render checks passed with `TERM=xterm-256color` and `NO_COLOR` unset.

Each site rebuilt from its tag matched the corresponding `site.tar` byte for byte. Before building, replay restores `coverage.json` and `coverage-history.json` from each archive and `suite.json` from 1.4.0 and 1.5.0. Without `suite.json`, those two tags display sample test results.

| **Tag** | **Matching Files** | **Differing Files** |
|---------|-------------------:|--------------------:|
| 1.2.0   |                422 |                   0 |
| 1.3.0   |                629 |                   0 |
| 1.4.0   |                665 |                   0 |
| 1.5.0   |                691 |                   0 |

The 1.3.0 site uses the tables shipped with the tag. The measurement and comparison checks rebuild those tables from the archived readings, where three Hohonu series differ from their pins at the same cutoff times. The following SHA-256 prefixes identify those discrepancies. The Reproduce overview excludes this release until the original readings can be recovered. Repacking the revised readings preserves the mismatch.

| **Hohonu Gauge** | **Pinned** | **Archived** |
|---|---|---|
| Bath | `2b734c0ab84d` | `430eb21f6769` |
| Chebeague Island | `ce0e4444fe6a` | `8f83ef14a8b3` |
| Machias ultrasonic | `43da9e03bf87` | `405114cc146d` |

### Replaying the Working Tree

With no tag, `tidemark replay` replays the working tree's changes in a clone over the local store instead, recording its runs under the clone's own `data/runs/`, comparing the rebuild with the newest release that carries a site, and serving the rebuild alone where none does, while the tables and rendered files the working tree tracks stay as they stand.

Either replay skips a step whose outputs are current on a second run, while a run stopped partway through unpacking the release's site unpacks it whole on the next. The clone installs the toolchain and the packages its own lockfiles pin, downloading whatever the caches lack, so a tag pinning versions that `main` does not replays on a fresh machine. The preview cards a tag's build draws stay under `.cache/previews/<tag>/` in the checkout, so a later clone of that tag takes each card from there rather than drawing it again. A replay of the working tree shares the checkout's own `.cache/previews/` instead, and each build drops from the folder only the cards no build sharing it wrote. The deployed site carries no `replay.json`, so its cabinet names no replay.

[^naturalearth2022]: Natural Earth 2022. "Natural Earth 1:10m Physical Vectors: Land, Minor Islands, and Lakes." Version 5.1.1. <https://www.naturalearthdata.com/downloads/10m-physical-vectors/>.

[^ngdc2009]: NOAA National Geophysical Data Center 2009. "ETOPO1 1 Arc-Minute Global Relief Model." *NOAA National Centers for Environmental Information*. <https://doi.org/10.7289/V5C8276M>.
