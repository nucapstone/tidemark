# The Analysis Graph

Everything ***Tidemark*** computes after fetching a file is a step, meaning a Python function that returns one result. A step's arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. Nothing in the project writes that order down, so a new step joins the analysis by declaring the function and naming what it reads.

This page sets out how a step is declared, what the project keeps between runs, where an analytic choice is written down, and what each run records, closing on what happens when a step returns a table in a shape the next step cannot use.

## Declaring a Step

A step is an ordinary function in the subpackage of whatever it produces, so the step that separates the gauges sits beside the catalog it reads rather than in a central file listing every stage in order. `tidemark run` computes every step the graph declares, and naming one on the command line computes that step and whatever it reads:

```bash
tidemark run targets
```

Hamilton's own documentation uses three words for these, which this page and the package's docstrings both keep:

| **Hamilton's Word** | **What It Names Here** |
|---|---|
| Node | *One step, meaning a function that returns one result* |
| Graph | *Every step together, with the order among them* |
| Driver | *The object that runs them, which `tidemark run` builds* |

Reading the order out of the functions rather than out of a written list means the two cannot disagree, since there is only one of them. The drawing below is read from those same declarations, so it holds the steps the package declares today and includes each further step as that step lands.

## The Cache Between Runs

Hamilton keeps a copy of every result under `.cache/hamilton/`, filed under a fingerprint of the code and the inputs that produced it. A rerun therefore repeats only a step whose fingerprint moved and reads every other result back as it stands. `tidemark cache` names the file holding each result a later run would read back, beside the steps the most recent run computed.

That fingerprint covers a step's own source alone, so two kinds of step would keep returning an old result after the thing they actually read changed:

- **A step that reads a file the graph did not write**, *because the file is no part of what Hamilton fingerprinted*
- **A step that delegates its work to a helper**, *because the helper's source sits outside the step's own*

Both kinds are therefore set to compute again on every run, which also makes each step reading their result run again whenever that result moves.

Nothing empties `.cache/hamilton/`, since `mise run data:clean` reaches `data/` alone. Removing that directory makes the next run compute every step again, which is what to do when a result saved under an older version of a library no longer loads.

## Every Setting Declared Once

Every analytic choice the comparison depends on is a field of `PipelineConfig`, each with a default, a note on where that default comes from, and the bound or the closed set of values it accepts, so a threshold is a named field a reader can look up instead of a number sitting in the middle of a function, and a value outside what a setting accepts is reported against that setting rather than failing somewhere later. The settings include the box around the Maine coast that the SWOT search covers and the distance from a gauge within which a SWOT measurement is compared against that gauge, beside the settings that narrow which measurements inside that distance count.

A minimum distance from the coast leaves out the samples nearest to land, which is where an altimeter cannot measure the water cleanly, as [The Moving Water](../related-work/water.md) sets out, and it defaults to zero so every sample is admitted until a distance is measured from this data rather than carried over from another coast. A quality setting names which of the states the SWOT product publishes a sample has to carry, and it defaults to the good samples alone, which the mission's [*Science Data Products User Handbook*](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) names as the ones a reader would normally use. Neither setting reaches the granule search, so a sample either one leaves out is still fetched, and widening the choice later needs no second fetch.

The settings reach the steps as a single input, which the cache fingerprints along with everything else, so a step that takes the settings computes again when any of them moves, and a step that takes none of them does not. Changing one takes two forms:

- **For one run**, *pass it to `tidemark run` as a flag, such as `--radius-m 50000` for a distance of 50 km*
- **For every run**, *set it in a `[tool.tidemark]` table in `pyproject.toml`*

The 50 km in that example sits inside the range other teams found the smallest differences at, as [The Moving Water](../related-work/water.md) reports, whereas the distance this project settles on is the one its own sweep across a range of distances picks out, so the default stands as a placeholder until then.

## The Record of Each Run

Every `tidemark run` records what it computed with under `data/runs/`, through the experiment tracker [Apache Hamilton](https://hamilton.apache.org/) ships, so a number in a finding traces back to the run behind it and two runs compare without computing either again. Each run's record holds:

- **The settings**, *every field of `PipelineConfig` as the run read it, from a flag, a `[tool.tidemark]` table, or its default*
- **The commit**, *the git commit the clone had checked out*
- **Whether the tree was dirty**, *meaning it differed from that commit, a file git does not track included unless `.gitignore` covers it, as it covers `data/` and `.cache/`*
- **The lockfile**, *a SHA-256 digest of `uv.lock`, which pins the version of every library the run imported*

Hamilton records its own hash of every step's source beside these, which its viewer numbers as the graph's version, and the commit and the lockfile name what that hash leaves out, meaning the code the steps call and the libraries they run on. The request behind each fetched file is recorded by the `manifest.json` in its directory rather than by the run. The record stays on the machine that ran it, and `mise run data:browse` opens Hamilton's viewer over every run recorded so far at `http://127.0.0.1:8123`, which runs on that same machine and needs no account. Nothing removes a record, since `mise run data:clean` leaves `data/runs/` in place, so clearing the history means deleting that directory by hand.

## Checking Each Table

Every step that returns a table is checked against a schema naming the columns the table carries and the values each column accepts. A table that breaks its schema stops the run at the step that computed it, rather than several steps later where the symptom would be a missing column or an impossible number with nothing left to say which step introduced it.
