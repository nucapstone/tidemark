# Held-Out Accuracy at the Anchors

The agency anchors fix the zero point of the network fit, so an anchor held out of the fit and read from the passes it shares with other gauges measures how closely SWOT sets a gauge's sensor elevation against a gauge the stakeholder treats as truth. ***Tidemark*** fits every gauge's sensor elevation beside each pass's offset and tilt by Student's t reweighted least squares, holds each anchor out in turn together with the sensors at its place, and reads the anchor's elevation from its own passes beside the offsets and tilts the rest give them. [`mise run data:compare`](../reproduce/tasks.md#data) computes every table here again from the series a fresh clone fetches, and [`mise run docs:render`](../reproduce/tasks.md#docs) writes each number.

## Each Anchor Held Out

The fit reads each residual without the correction [Corrections That Did Not Hold](corrections.md) records, since the pass offset already takes up the error a pass shares across its gauges. The table gives the held-out elevation less the anchor's zero point in centimeters beside the ends of its 95% interval from drawing the passes again, and the median residual over the same passes as the single-gauge baseline reads it. The sentence above the table counts how often the zero point falls inside that interval, the check of coverage Piecuch and colleagues ran on a model of the gauges along this coast[^piecuch2017].

<!-- tidemark-accuracy-spread -->
<!-- /tidemark-accuracy-spread -->

<!-- tidemark-accuracy-anchored -->
<!-- /tidemark-accuracy-anchored -->

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>
