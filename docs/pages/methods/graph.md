# The Analysis Graph

Everything ***Tidemark*** computes after fetching a file is a step, meaning a Python function that returns one result. A step's arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. Nothing in the project writes that order down, so a new step joins the analysis by declaring the function and naming what it reads.

This page sets out how a step is declared, what the project keeps between runs, where an analytic choice is written down, and what happens when a step returns a table in a shape the next step cannot use.

## Declaring a Step

A step is an ordinary function in the subpackage of whatever it produces, so the step that separates the gauges sits beside the catalog it reads rather than in a central file listing every stage in order. `tidemark run` computes every step the graph declares, and naming one on the command line computes that step and whatever it reads:

```bash
tidemark run targets
```

Hamilton calls a step a node, the steps together a graph, and the object that runs them a driver, which is the vocabulary its own documentation uses. Reading the order out of the functions rather than out of a written list means the two cannot disagree, since there is only one of them.

## The Cache Between Runs

Hamilton keeps a copy of every result under `.cache/hamilton/`, filed under a fingerprint of the code and the inputs that produced it. A rerun therefore repeats only a step whose fingerprint moved and reads every other result back as it stands. `tidemark cache` names the file holding each result a later run would read back, beside the steps the most recent run computed.

That fingerprint covers a step's own source alone, which matters for two kinds of step. A step that reads a file the graph did not write would go on serving its old result after the file changed, and a step that hands its work to a helper would go on serving its old result after the helper changed, because neither the file nor the helper is part of what Hamilton fingerprinted. Both kinds are therefore set to compute again on every run, which also makes each step reading their result run again whenever that result moves.

Nothing empties `.cache/hamilton/`, since `mise run data:clean` reaches `data/` alone. Removing that directory makes the next run compute every step again, which is what to do when a result saved under an older version of a library no longer loads.

## Every Setting Declared Once

Every analytic choice the comparison depends on is a field of `PipelineConfig`, each with a default and a note on where that default comes from, so a threshold is a named field a reader can look up rather than a number sitting in the middle of a function. The settings include the box around the Maine coast that the SWOT search covers and the distance from a gauge within which a SWOT measurement is compared against that gauge.

The settings reach the steps as a single input, which the cache fingerprints along with everything else, so a step that reads a setting computes again when that setting moves and a step that ignores it does not. To try a different value for one run, pass it to `tidemark run` as a flag, such as `--config.radius-m 2000` for a distance of 2 km. To change it for every run, set it in a `[tool.tidemark]` table in `pyproject.toml`.

## Checking Each Table

Every step that returns a table is checked against a schema naming the columns the table carries and the values each column accepts. A table that breaks its schema stops the run at the step that computed it, rather than several steps later where the symptom would be a missing column or an impossible number with nothing left to say which step introduced it.

## Drawing the Steps

The drawing below is written from the graph itself rather than kept by hand, so it cannot show an arrangement of steps the code no longer has:

```bash
mise run docs:draw
```

Hamilton emits the drawing's boxes in the order a set iterates them, which moves from one process to the next, so the task fixes that order before it draws. The committed figure therefore reproduces byte for byte through this task, and a redraw that changes the file is a sign the steps themselves changed.

![The station catalog feeding the two gauge tables the comparison reads, each table checked against its schema before the next step takes it.](../figures/pipeline.png)
