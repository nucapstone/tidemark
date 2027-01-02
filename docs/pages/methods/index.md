# Methods

A page in this section sets out what ***Tidemark*** computes from the data, the pass schedule included, and why each step is built the way it is, for a reader who wants the reasoning behind the code.

[The Analysis Graph](graph.md) takes each part of that in turn:

| **Section** | **What It Covers** |
|---|---|
| [Declaring a Step](graph.md#declaring-a-step) | *How a step is written, and how the order among them is read out of the functions* |
| [Anchors and Targets](graph.md#anchors-and-targets) | *Which gauges the first steps hold as anchors and which as targets* |
| [Each Step's Key](graph.md#each-step-s-key) | *What a step's result is kept under, and which steps compute on every run* |
| [Every Setting Declared Once](graph.md#every-setting-declared-once) | *Where an analytic choice is written down, and how to change one* |
| [Each Run's Record](graph.md#each-run-s-record) | *What each run records beside its results, and where to browse the runs recorded so far* |
| [Checking Each Table](graph.md#checking-each-table) | *How a table breaking its schema stops the run where it was produced* |

[The Pass Schedule](schedule.md) then sets out the passes covering each gauge, each gauge's place across the swath, the looks due there and those the fetched passes hold, the gauges one pass number alone covers, and the columns of each table the package ships for it.

[From Samples to One Height](heights.md) sets out which samples around a gauge count toward a pass, which level of product each pass reads, and how each pass reduces to one height beside its uncertainty.

[SWOT Against the Gauges](residuals.md) pairs each pass with the gauge's level at its instant, screens the readings and the gauges the comparison reads, and draws each gauge's residuals.

[Comparing the Two Elevations](comparison.md) sets out the comparison in the words a low-cost gauge's own record uses, the residual's parts, the sensor elevation a pass sets at a gauge no survey has reached, and the statistics of each gauge's residuals.

[Fitting the Network](network.md) sets out how each gauge's sensor eras and zero-distance readings split fitted elevations between sensor elevations and offsets, how Student's t reweighted least squares with SQUAREM solves for every gauge and pass together, and how whole-pass resampling and held-out folds measure uncertainty.

[Tuning the Height](tuning.md) sets out the grid of settings the sweep scores on the anchors held out in turn, the two transfers that move a pass's height to its gauge, the setting the sweep keeps, and the record a gauge needs.

[Reproduce](../reproduce/index.md) then sets out how a fresh clone computes each table again and what a change passes before it reaches `main`.
