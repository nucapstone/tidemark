# Methods

A page in this section sets out how ***Tidemark*** computes its comparison and why each part of it is built the way it is, for a reader who has followed the problem and the inputs, and now wants the reasoning behind the code. The [Sources](../sources/index.md) section says what the project reads, whereas a page here says what it does with those readings.

[The Analysis Graph](graph.md) takes each part of that in turn:

| **Section** | **What It Covers** |
|---|---|
| [Declaring a Step](graph.md#declaring-a-step) | *How a step is written, and how the order among them is read out of the functions* |
| [Each Run Computes Every Step](graph.md#each-run-computes-every-step) | *Why no result is read back from Hamilton's cache* |
| [Every Setting Declared Once](graph.md#every-setting-declared-once) | *Where an analytic choice is written down, and how to change one* |
| [The Record of Each Run](graph.md#the-record-of-each-run) | *What each run records beside its results, and where to browse the runs recorded so far* |
| [Checking Each Table](graph.md#checking-each-table) | *How a table breaking its schema stops the run where it was produced* |

[The Pass Schedule](schedule.md) sets out which SWOT passes cover each gauge, where across the swath each gauge sits, and which gauges one pass number alone covers.

[From Samples to One Height](heights.md) sets out which samples around a gauge count toward a pass, which level of product each pass reads, and how each pass reduces to one height beside its uncertainty.

The [Reproduce](../reproduce/index.md) section covers running any of this on a fresh machine, and the [Reference](../reference/index.md) section holds the field-by-field tables these pages refer to.
