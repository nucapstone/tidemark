# Background

The pages in this section explain why a gauge's reading is unusable until its sensor has been surveyed, and what a satellite could change, for a reader who has not spent time around tide gauges or vertical datums, drawing on what the people who run Maine's gauge network have published about it.

## The Question

***Tidemark*** asks whether the passes of the Surface Water and Ocean Topography (*SWOT*) satellite over a gauge set the gauge's sensor elevation as closely as a field survey does[^baranes2026]. The criterion is the spread of the differences between the elevation the passes set at each surveyed gauge and its survey, held against the five centimeters the survey protocol is designed to hold the total vertical uncertainty under[^baranes2026]. The approach that meets it is the held-out fit of [the accuracy measurement](https://github.com/nucapstone/tidemark/issues/179), which fits every gauge and every pass together and scores the elevation it sets at each gauge on a fit that left that gauge out. [Summary](../findings/summary.md) answers the question from the tables the package ships.

## The Pages

[The Unsurveyed Gauge](network.md) starts from why a coastal flood forecast reaches so few Maine towns, explains what a low-cost gauge measures and what its survey supplies, and ends on what a satellite could change.

[The Recorded Talk](talk.md) plays the team's talk on the project, a chapter for each slide, with the figure each slide shows drawn beside the recording.

Once the problem is clear, [Data](../data/index.md) says where each kind of data the comparison reads comes from.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
