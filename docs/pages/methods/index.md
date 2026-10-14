# The Computation

A page in this section sets out what ***Tidemark*** computes from the data, the pass schedule included, and why each step is built the way it is, for a reader who has followed the problem and the data and now wants the reasoning behind the code. [Data Sources](../sources/index.md) says where each kind of data comes from, whereas a page here says what the project computes from it.

[The Analysis Graph](graph.md) takes each part of that in turn:

| **Section** | **What It Covers** |
|---|---|
| [Declaring a Step](graph.md#declaring-a-step) | *How a step is written, and how the order among them is read out of the functions* |
| [Each Run Computes Every Step](graph.md#each-run-computes-every-step) | *Why no result is read back from Hamilton's cache* |
| [Every Setting Declared Once](graph.md#every-setting-declared-once) | *Where an analytic choice is written down, and how to change one* |
| [The Record of Each Run](graph.md#the-record-of-each-run) | *What each run records beside its results, and where to browse the runs recorded so far* |
| [Checking Each Table](graph.md#checking-each-table) | *How a table breaking its schema stops the run where it was produced* |

[The Pass Schedule](schedule.md) sets out which SWOT passes cover each gauge, where across the swath each gauge sits, and which gauges one pass number alone covers.

[Reproducing the Work](../reproduce/index.md) takes a reader from an empty directory to a machine that fetches the data and runs the comparison, and [Tables by Name](../reference/index.md) says what a column, a field, an option, a task, or a color is, looked up by its name.
