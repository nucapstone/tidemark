# Methods

A page in this section sets out what ***Tidemark*** computes from the data, the pass schedule included, and why each step is built the way it is. Each page is written for a reader who has read in [Background](../background/index.md) why a gauge's reading is unusable until its sensor has been surveyed, and in [Data](../data/index.md) where each kind of data the comparison reads comes from, and who now wants the reasoning behind the code.

[The Analysis Graph](graph.md) takes each part of that in turn:

| **Section** | **What It Covers** |
|---|---|
| [Declaring a Step](graph.md#declaring-a-step) | *How a step is written, and how the order among them is read out of the functions* |
| [Anchors and Targets](graph.md#anchors-and-targets) | *Which gauges the first steps hold as anchors and which as targets* |
| [Each Run Computes Every Step](graph.md#each-run-computes-every-step) | *Why no result is read back from Hamilton's cache* |
| [Every Setting Declared Once](graph.md#every-setting-declared-once) | *Where an analytic choice is written down, and how to change one* |
| [The Record of Each Run](graph.md#the-record-of-each-run) | *What each run records beside its results, and where to browse the runs recorded so far* |
| [Checking Each Table](graph.md#checking-each-table) | *How a table breaking its schema stops the run where it was produced* |

[The Pass Schedule](schedule.md) then sets out which SWOT passes cover each gauge, where across the swath each gauge sits, which looks are due there and which of them the fetched passes hold, and which gauges one pass number alone covers.

[Reproduce](../reproduce/index.md) then takes a reader from an empty directory to a machine that fetches the data and runs the comparison, and sets out what a change passes before it reaches `main`.
