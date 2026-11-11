# SWOT Against the Gauges

Where a Surface Water and Ocean Topography (SWOT) pass crosses a gauge, the height the pass gives and the level the gauge publishes describe the same water surface, so the difference between them, the **residual**, measures how far the two disagree. At an anchor, whose vertical reference an agency established, the residual measures SWOT's own error, whereas at a target, a low-cost gauge, it measures the SWOT estimate against the sensor elevation the network's published levels use, which is the gauge's field survey wherever the network uses one. The comparison here reads each gauge's published water level rather than the distance its sensor measures, since no gauge publishes that distance.

Rebuild the comparison the package ships with [`mise run data:compare`](../reproduce/tasks.md#data), which reads the passes `tidemark fetch swot` kept and the series `tidemark fetch gauges` kept through the `pairs`, `screens`, and `residuals` steps of [the analysis graph](graph.md), each pass's height coming from the reduction [From Samples to One Height](heights.md) sets out.

## Pairing a Pass

Each pass at a gauge pairs with the gauge's level at the instant the line of the swath crossing the gauge was measured, interpolated linearly in time between the readings on either side of that instant, as Fan and colleagues pair a pass with a gauge[^fan2026]. A pass whose readings on either side sit more than `window-minutes` apart, 30 minutes by default, pairs with no level, since an interpolation across a longer gap spans an outage rather than the time between two readings. Both sides of a pair read on NAVD 88, the pass's height through the steps the heights page sets out and the gauge's level as the gauge publishes it, or through the [offset](../data/stations.md#the-navd-88-offset) the station catalog measures for Bar Harbor and Camp Ellis, so the residual is the pass's height less the paired level, the opposite sign of the gauge minus SWOT differences Fan and colleagues report. The drawing below sets made-up readings around one pass, illustrative rather than measured, and each choice above it moves the readings either side of the pass against the window.

## Screening the Readings

A reading counts toward a pair only where no QARTOD test failed it, which the aggregate flag `qartod_qc_rollup` records, and the `screens` table counts the readings this removes at each gauge over the days its passes span. A reading also counts only where it sits off the level a gauge reports when its sensor measures no distance, which the `no_distance` screen reads from each gauge's published series as the series maximum wherever readings on more than one day share it. That screen removes every reading at the level whatever its QARTOD flags, and the `screens` table counts those no QARTOD test failed. Over the days the passes span, every reading at that level in the shipped series also fails a QARTOD test, so the `no_distance` count is zero at every gauge. The rating the Coastal Dynamics Lab at the Gulf of Maine Research Institute (GMRI) gives each gauge, kept in `src/tidemark/sources/gauges/tables/ratings.toml`, sets which gauges the comparison reads:

- **Dropped** *gauges, which the lab leaves out for the reason `ratings.toml` records beside each, such as the three USGS gauges inland on the Kennebec, pair with no pass, and the `screens` table counts every reading of each as removed*
- **Lower quality** *gauges, which the lab surveyed with a lower grade technique, stay in the comparison and are marked*
- **Pending** *gauges, which the lab has not rated yet, stay in the comparison and are marked until the lab rates them*

Wells, which NOAA removed on 2022-08-03, shows no row in the figure, since its record ends before SWOT's first pass over it.

An anchor whose NAVD 88 offset is less certain than its residuals are spread is marked as uncertain. Camp Ellis is one, since [its monitoring location](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-432742070225401?f=html) at USGS gives the altitude of its gage datum as 0.0 ft above NAVD 88 within 4.3 ft, or 1.31 m, interpolated from a digital elevation model rather than surveyed.

## Each Gauge Against SWOT

The `residuals` table summarizes each gauge by the median of the residuals of the passes the [robust screen](comparison.md#each-gauge-s-statistics) keeps, each pass weighed alike, which a few stray passes barely move, the median absolute deviation of those residuals about that median, and the passes behind them, beside the further statistics [Comparing the Two Elevations](comparison.md#each-gauge-s-statistics) sets out. These numbers are computed at the default 5 km search radius, each rounded to a tenth of a millimeter. The figure below draws each gauge's median as a point on the line of its median absolute deviation, the anchors apart from the targets, against the five centimeters a field survey's protocol is designed to hold the total vertical uncertainty under[^baranes2026], drawn either side of zero, and `mise run data:compare` regenerates the table it draws. [The Large Target Biases](../findings/statistics.md#the-large-target-biases) traces each target whose median sits far below zero to its gauge's published record.

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
