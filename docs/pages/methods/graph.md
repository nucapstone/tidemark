# The Analysis Graph

Everything ***Tidemark*** computes after fetching a file is a step, meaning a Python function that returns one result. A step's arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. Nothing in the project writes that order down, so a new step joins the analysis by declaring the function and naming what it reads.

## Declaring a Step

A step is an ordinary function in the subpackage of whatever it produces, so the step that separates the gauges sits beside the catalog it reads. `tidemark run` computes every step the graph declares, and naming one on the command line computes that step and whatever it reads:

```bash
tidemark run targets
```

Hamilton's own documentation, like the package's docstrings, names these with three words:

| **Hamilton's Word** | **What It Names Here** |
|---|---|
| Node | *One step, meaning a function that returns one result* |
| Graph | *Every step together, with the order among them* |
| Driver | *The object that runs them, which `tidemark run` builds* |

The drawing below is read from those declarations, so it holds exactly the package's steps.

## Each Run Computes Every Step

`tidemark run` computes every step it is asked for on every run, rather than reading a result back from Hamilton's cache under `.cache/hamilton/`, because that cache files a result under a fingerprint of the step's own source and its inputs, which misses a file the graph did not write and the code a step calls. `mise run data:clean` reaches `data/` alone, so the cache stays until `.cache/hamilton/` is deleted by hand.

## Every Setting Declared Once

Every analytic choice the steps depend on is a field of `PipelineConfig`, each with a default, a note on where that default comes from, and the bound or the closed set of values it accepts, so a value outside what a setting accepts is reported against that setting. The settings name the SWOT collection, the file each pass is read from, the distance around each gauge within which a fetch keeps a SWOT measurement, a search radius, a distance from the coast, a quality band, and a height reference.

The distance from the coast defaults to zero, and the quality band defaults to the good samples alone, which the mission's [*Science Data Products User Handbook*](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) names as the ones a reader would normally use.

The settings reach the steps as the single input `config`, and changing one takes two forms:

- **For one run**, *pass it to `tidemark run` as the flag named for its field, which [The Command Line](../reference/commands.md#tidemark-run) lists*
- **For every run**, *set it in a `[tool.tidemark]` table in `pyproject.toml`*

## The Record of Each Run

Every `tidemark run` records what it computed with under `data/runs/`, through Hamilton's experiment tracker, so a number in a finding traces back to the run behind it, and two runs compare without computing either again. Each run's record holds:

- **The settings**, *every field of `PipelineConfig` as the run read it, from a flag, a `[tool.tidemark]` table, or its default*
- **The commit**, *the git commit the clone had checked out*
- **Whether the tree was dirty**, *meaning it differed from that commit, a file git does not track included unless `.gitignore` covers it, as it covers `data/` and `.cache/`*
- **The lockfile**, *a SHA-256 digest of `uv.lock`, which pins the version of every library the run imported*
- **The derived tables**, *each table a step derives from another table, written as Parquet into the run's own directory with every column but one of floats or of integers no wider than 64 bits as text, a list as its items joined by commas and an instant in ISO 8601, and named in the record wherever the table holds a row, so Hamilton's viewer shows each table the record names*

Hamilton records its own hash of every step's source beside these, which its viewer numbers as the graph's version, and the commit and the lockfile name what that hash leaves out, meaning the code the steps call and the libraries they run on. The request behind each fetched file is recorded by the `manifest.json` in its directory, rather than by the run, and each of a gauge's ranges names the instants it covers in its file name. The record stays on the machine that ran it, where `mise run data:browse` opens Hamilton's viewer over every recorded run at `http://127.0.0.1:8123`, with no account. `mise run data:clean` leaves `data/runs/` in place, so clearing the history means deleting that directory by hand.

## Checking Each Table

Every step that returns a table is checked against a schema naming the columns the table carries and the values each column accepts. A table that breaks its schema stops the run at the step that computed it.
