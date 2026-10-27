# The Sandbox

A release of ***Tidemark*** carries the data its visuals were drawn from and the site its build deployed, so a reader can take one release, rebuild its site from its own code and data, and compare the two file by file. This page holds every visual on the site that reads data, beside the file it reads, the commit the site's build read, the release whose data feeds that file, and what the last replay found for it.

## The Cabinet

Each part of the site keeps its visuals in a drawer of its own, and lifting a visual onto the glass draws it live, as it draws on its own page. The site's build reads each visual's data from the modules that draw it, so a visual a change adds joins its drawer with nothing new to declare, and a visual its code alone draws, such as the palette or the analysis graph, stays out of the cabinet.

## Beneath Each Visual

Every visual on the site carries a benchmark disk on the line beneath it, beside the short commit its build read. Resting the pointer on the disk, pressing it, or reaching it with the keyboard turns it over and opens the commit, the data file the visual reads at that commit, and the release whose tars carry the parts that file is rebuilt from, each linking where it can be read on GitHub. A visual drawn from the station catalog names its commit and its data file, and a visual its code alone draws names its commit alone.

## Replaying a Release

`mise run site:replay -- <tag>` replays the release a tag names in a clone of that tag, from the release's own tars and the code they were packed beside:

1. Seeds the clone through the tag's own `tidemark fetch swot --release <tag>` and `tidemark fetch gauges --release <tag>`, which fetch nothing from any source and fail on any part `parts.json` records that the release lacks
2. Runs the tag's own `tidemark schedule --check` and `tidemark excerpt --check`, which rebuild the shipped tables from exactly the parts `parts.json` records, then `docs:render --check` and the drawings' snapshots
3. Builds the tag's site and compares it with the release's `site.tar` file by file, naming each file that differs and each visual it feeds
4. Writes what it found to `replay.json` beside the rebuild, which this page reads, and serves the release's site and the rebuild side by side

With no tag, `mise run site:replay` replays the working tree's changes in a clone over the local store instead, comparing the rebuild with the newest release that carries a site and serving the rebuild alone where none does, while the tables and rendered files the working tree tracks stay as they stand. A step whose outputs are current is skipped on a second run, and the deployed site carries no `replay.json`, so its cabinet names no replay.
