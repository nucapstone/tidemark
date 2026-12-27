# The Analysis Graph

***Tidemark*** computes its analysis as steps, each a Python function that returns one result. A step's arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. Nothing in the project writes that order down, so a new step joins the analysis by declaring the function and naming what it reads.

## Declaring a Step

A step is an ordinary function in the subpackage of whatever it produces, so the step that separates the gauges sits beside the catalog it reads. [`tidemark run`](../reproduce/commands.md#tidemark-run) computes every step the graph declares, reading a result back wherever [Each Step's Key](#each-step-s-key) finds it kept. Naming one on the command line computes that step and whatever it reads:

```bash
tidemark run targets
```

Hamilton's own [glossary](https://hamilton.apache.org/concepts/glossary/), like the package's docstrings, calls a step a node, the steps and the order among them a graph, and the object that runs them a driver, which `tidemark run` builds. The drawing below is read from those functions, so it holds exactly the package's steps.

The drawing sets each step in the column of its depth, the longest run of steps between it and a step reading none, behind a column of each `tidemark fetch` whose directory a step takes a snapshot of. Drag a step, or hold Alt with the up or down arrow on it, to move it up or down its column, and press Reset positions to set every step back. Press Expand the graph to lay the drawing over the whole window, where each step shows a summary of what it computes beneath its name. The control at the right end of a step's box opens the step into the process it runs, read from the record the step declares beside itself in the package. That process sets out each operation in order, side by side where the step splits by level or by file, with every setting the operation reads beside that setting's default and every function that runs it. Press Minimize the graph or Escape to set the drawing back on the page, which closes every open step.

## Anchors and Targets

The [station catalog](../data/stations.md) holds two kinds of gauge, the [anchors and the targets](../data/stations.md#anchors-and-targets), and its `anchor` column says which is which. The graph's first steps read the catalog the package ships, and two of them narrow it to each kind, `anchors` to the anchors and `targets` to the targets. The comparison holds an anchor's vertical reference rather than estimating it, and judges a target that has a Global Navigation Satellite System (*GNSS*) survey against that survey.

The split matters because the comparison reads a satellite pass across every gauge that pass crosses, and an anchor constrains what that pass contributes. The NOAA stations[^coops2026] all sit on the open coast, whereas the [USGS gauges](../data/stations.md#the-services)[^usgs1994] sit up two rivers, where a pass covers only the one at Camp Ellis[^swot2025], as [The Kennebec Gap](../findings/coverage.md#the-kennebec-gap) sets out.

`Catalog.shipped()` reads the catalog, and its `low_cost`, `anchors`, and `unsurveyed` properties hold the targets, the anchors, and the gauges carrying no surveyed elevation.

## Each Step's Key

`tidemark run` reads a step's result back from [Hamilton's cache](https://hamilton.apache.org/concepts/caching/) under `.cache/hamilton/` wherever an earlier run computed it under the same key, and computes the step again otherwise. Hamilton versions a step's code by the step's own source alone and, as its guide on caching says, does not version the functions that source calls, so the package's `StepCache` widens the key to cover:

- **The code**, *the step's own source beside every Python file of the package, the name and version of each installed library, and the interpreter's version*
- **The data**, *the fingerprint of each result the step reads, a table's covering each column's name and type beside its rows*
- **The settings**, *every field of `PipelineConfig`, for a step that reads `config`*

A step reading a directory under `data/` reads it through a snapshot, which holds the text of the directory's `manifest.json` and the SHA-256 of every other file its record names, the directory's `revisions.json` among them, and reads exactly the files the snapshot lists other than those two records. These steps take one:

- `parts`, of the passes the fetch kept, which `tracks` reads
- `samples`, of the samples table once it brings the table up to date, which `coasts`, `heights`, `selection`, and `sweep` read
- `geoid`, of the GEOID18 grid, which `heights` and `sweep` read
- `gnss`, of the Nevada Geodetic Laboratory's table of GNSS station velocities, which `heights` reads
- `series`, of each gauge's series, one for each gauge the catalog holds, which `pairings` reads once for the `pairs`, `screens`, `constituents`, `gaps`, and `outages` tables it splits into, which `checks` reads at each NOAA station for the `references` and `shortened` tables, and which `warming` reads at Machias and at Cutler Farris Wharf for the `correction`, `sensitivity`, and `sizes` tables

The steps taking a snapshot are computed on every run, since no key covers the files they read or write, and so are `catalog`, `harmonics`, and `ratings`, which read the tables the package ships, and each saver writing a table into a run's directory. Since `tracks` reads the snapshot of the parts in place of the settings, its result is read back however a setting changes, unless the fetch's request records that setting. A run naming no step leaves out the `sweep` step and every step reading it, which a run computes only where it names one of them, since the sweep reduces every pass at the scored gauges under each setting its grid writes down.

[`tidemark cache`](../reproduce/commands.md#tidemark-cache) names the file holding each kept result beside whether the most recent run computed it, and under `--check` computes every kept step again with nothing read back, naming each whose result differs from the one kept under the same key and each whose key the cache does not hold, which it could not compare. A change to any module of the package gives every step a new key, so the check fails where it could not compare every kept step, closing on a line that counts those steps and names [`tidemark run`](../reproduce/commands.md#tidemark-run), which files each result under its new key. [`mise run data:clean`](../reproduce/tasks.md#data) reaches `data/` alone, so the cache stays until `.cache/hamilton/` is deleted by hand.

## Every Setting Declared Once

Every analytic choice the steps depend on is a field of `PipelineConfig`, each with a default, a note on where that default comes from, and the bound or the closed set of values it accepts, so a value outside what a setting accepts is reported against that setting. [The Command Line](../reproduce/commands.md#tidemark-run) lists every setting under `tidemark run` beside its default. The quality band defaults to the good samples alone, which the mission's [*Science Data Products User Handbook*](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) names as the ones a reader would normally use.

The settings reach the steps as the single input `config`, and changing one takes two forms:

- **For one run**, *pass it to `tidemark run` as the flag named for its field*
- **For every run**, *set it in a `[tool.tidemark]` table in `pyproject.toml`*

## Each Run's Record

Every `tidemark run` records what it computed with under `data/runs/`, through Hamilton's experiment tracker, so a number in a finding traces back to the run behind it, and two runs compare without computing either again. Each run's record holds:

- **The settings**, *every field of `PipelineConfig` as the run read it*
- **The commit**, *the git commit the clone had checked out*
- **Whether the tree was dirty**, *meaning it differed from that commit, a file git does not track included unless `.gitignore` covers it, as it covers `data/` and `.cache/`*
- **The lockfile**, *a SHA-256 digest of `uv.lock`, which pins the version of every library the run imported*
- **The derived tables**, *each table a step derives from another table, read directly or through steps returning an object, written as Parquet into the run's own directory with every column as text unless it holds floats or integers no wider than 64 bits, a list as its items joined by commas and an instant in ISO 8601, and named in the record wherever the table holds a row, so Hamilton's viewer shows each table the record names*

Hamilton records its own hash of every step's source beside these, which its viewer numbers as the graph's version, and the commit and the lockfile name what that hash leaves out, meaning the code the steps call and the libraries they run on. The request behind each fetched file is recorded beside that file rather than by the run, as [The Ranges on Disk](../data/series.md#the-ranges-on-disk) and [The Parts on Disk](../data/swot.md#the-parts-on-disk) set out. The record stays on the machine that ran it, where [`mise run data:browse`](../reproduce/tasks.md#data) opens Hamilton's viewer over every recorded run at `http://127.0.0.1:8123`, with no account. `mise run data:clean` leaves `data/runs/` in place, so clearing the history means deleting that directory by hand.

## Checking Each Table

Every step that returns a table is checked against a [pandera](https://pandera.readthedocs.io/) schema naming the columns the table carries and the values each column accepts. A table that breaks its schema stops the run at the step that computed it.

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

[^usgs1994]: United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.
