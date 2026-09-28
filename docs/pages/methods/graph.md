# The Analysis Graph

Everything ***Tidemark*** computes after fetching a file is a step, meaning a Python function that returns one result. A step's arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. Nothing in the project writes that order down, so a new step joins the analysis by declaring the function and naming what it reads.

This page sets out how a step is declared, where an analytic choice is written down, and what each run records, closing on what happens when a step returns a table in a shape the next step cannot use.

## Declaring a Step

A step is an ordinary function in the subpackage of whatever it produces, so the step that separates the gauges sits beside the catalog it reads. `tidemark run` computes every step the graph declares, and naming one on the command line computes that step and whatever it reads:

```bash
tidemark run targets
```

Hamilton's own documentation uses three words for these, which this page and the package's docstrings both keep:

| **Hamilton's Word** | **What It Names Here** |
|---|---|
| Node | *One step, meaning a function that returns one result* |
| Graph | *Every step together, with the order among them* |
| Driver | *The object that runs them, which `tidemark run` builds* | The drawing below is read from those same declarations, so it holds exactly the steps the package declares.

## Each Run Computes Every Step

`tidemark run` computes every step it is asked for on every run, reading no result back from Hamilton's cache under `.cache/hamilton/`. That cache files a result under a fingerprint of the step's own source and its inputs, which misses a file the graph did not write and the code a step calls. Nothing empties `.cache/hamilton/`, since `mise run data:clean` reaches `data/` alone.

## Every Setting Declared Once

Every analytic choice the steps depend on is a field of `PipelineConfig`, each with a default, a note on where that default comes from, and the bound or the closed set of values it accepts, so a value outside what a setting accepts is reported against that setting. The settings include the SWOT collection and the file each pass is read from, the distance around each gauge within which a fetch keeps a SWOT measurement, and the distance from a gauge within which a SWOT measurement is compared against that gauge, beside the settings that narrow which measurements inside that distance count.

A minimum distance from the coast leaves out the samples nearest to land, which is where an altimeter cannot measure the water cleanly, as [The Moving Water](../related-work/water.md) sets out, and it defaults to zero, which admits every sample. A quality setting names the band a sample's quality flag has to fall in, among the four the SWOT product's own description reads from that flag, and it defaults to the good samples alone, which the mission's [*Science Data Products User Handbook*](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) names as the ones a reader would normally use. Neither setting reaches the granule search, so a sample either one leaves out is still fetched and a wider choice needs no second fetch.

The settings reach the steps as the single input `config`, and changing one takes two forms:

- **For one run**, *pass it to `tidemark run` as the flag named for its field, which [The Command Line](../reference/commands.md#tidemark-run) lists*
- **For every run**, *set it in a `[tool.tidemark]` table in `pyproject.toml`*

## The Record of Each Run

Every `tidemark run` records what it computed with under `data/runs/`, through the experiment tracker [Apache Hamilton](https://hamilton.apache.org/) ships, so a number in a finding traces back to the run behind it and two runs compare without computing either again. Each run's record holds:

- **The settings**, *every field of `PipelineConfig` as the run read it, from a flag, a `[tool.tidemark]` table, or its default*
- **The commit**, *the git commit the clone had checked out*
- **Whether the tree was dirty**, *meaning it differed from that commit, a file git does not track included unless `.gitignore` covers it, as it covers `data/` and `.cache/`*
- **The lockfile**, *a SHA-256 digest of `uv.lock`, which pins the version of every library the run imported*
- **The derived tables**, *each table a step derives from another table, written as Parquet into the run's own directory*

Hamilton records its own hash of every step's source beside these, which its viewer numbers as the graph's version, and the commit and the lockfile name what that hash leaves out, meaning the code the steps call and the libraries they run on. The request behind each fetched file is recorded by the `manifest.json` in its directory rather than by the run. The record stays on the machine that ran it, and `mise run data:browse` opens Hamilton's viewer over every run recorded so far at `http://127.0.0.1:8123`, which runs on that same machine and needs no account. Nothing removes a record, since `mise run data:clean` leaves `data/runs/` in place, so clearing the history means deleting that directory by hand.

## Checking Each Table

Every step that returns a table is checked against a schema naming the columns the table carries and the values each column accepts. A table that breaks its schema stops the run at the step that computed it.
