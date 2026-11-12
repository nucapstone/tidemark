# Offsets and Spreads

Where a Surface Water and Ocean Topography (SWOT) pass crosses a gauge, the difference between the height the pass gives and the level the gauge publishes is the **residual**, and the median of a gauge's residuals over every pass is its **offset**. At an agency anchor the offset measures SWOT itself, so the median of the offsets at the anchors whose datum the comparison trusts, the **median anchor offset**, measures SWOT on this coast, whereas at a network gauge the offset less the median anchor offset is the change SWOT measures in the sensor elevation the gauge's published levels rest on. Hay and colleagues measured an absolute bias of −10.3 mm in SWOT's heights against GNSS buoys in Bass Strait, SWOT reading low at every site, with a standard deviation of 33 mm across the residuals of every site pooled[^hay2025].

Every figure on this page reads the tables `tidemark compare` and `tidemark measure` ship, which [`mise run data:compare`](../reproduce/tasks.md#data) and [`mise run data:measure`](../reproduce/tasks.md#data) compute again from the passes and the series a fresh clone fetches, each pass's height built as [From Samples to One Height](../methods/heights.md) sets out and paired with the gauge as [SWOT Against the Gauges](../methods/residuals.md) sets out. Each height is the median over a pass's samples within 5 km of the gauge, from AVISO's Level 3 Unsmoothed product[^aviso2024] where it reaches the gauge and from PO.DAAC's Level 2 Unsmoothed product[^swot2025] elsewhere, so no figure here draws a sample of either product itself. The filter at the foot of the window picks the gauge on a map of the coast and the pass on a calendar of the days the satellite came over it, and every figure below follows that pick, as does the page's address, so a link opens on the same gauge and pass.

## Every Gauge’s Offset

The figure below draws each gauge's offset as a point on the line of its median absolute deviation (*MAD*) over its passes, the anchors apart from the targets, against the five centimeters a field survey's protocol is designed to hold the total vertical uncertainty under[^baranes2026], and `mise run data:compare` regenerates the table it draws. A sample counts toward a height only where it lies at least 1 m out to sea from the coastline, so a gauge upriver of where the coastline crosses the river's mouth, such as the one at the Verona Bridge in Bucksport, holds no pass.

## One Gauge, Pass by Pass

The figure below follows one gauge through every pass, its level and SWOT's height on NAVD 88 at each pass over SWOT less the gauge, and every residual piled by value beneath them. Its pills group the passes by year or by the way the satellite flew, and pressing a group's chip drops its passes from every chart and from the median the figure leads with. A dashed line marks the median of each group's kept passes, the gauge's offset where the passes stand as one group, and a press on any pass picks it for every figure on the page. `mise run data:compare` regenerates the table every chart draws.

## From Ellipsoid to Residual

The figure below traces the pass picked at the gauge picked from the ellipsoid to its residual, the staff placing the pass in the gauge's tide beside a telescope that magnifies each step from meters to centimeters. The height starts above the WGS 84 ellipsoid, moves into the NAD83(2011) frame, takes out the GEOID18 geoid height to stand on NAVD 88, and moves back to epoch 2010.0 by the land's motion beneath the gauge, before the gauge's level interpolated to the pass comes out. The height above the ellipsoid, the move into NAD83(2011), and the geoid height are each the median over the pass's samples of what that step adds, so the three need not add exactly to the height on NAVD 88 beneath them, whereas the land's motion moves the pass as a whole.

## One Pass Across the Gauges

The figure below takes the pass picked, or the pass of three gauges or more nearest it in time, and sets each gauge it crossed against that gauge's offset, the median of its residuals over every pass there, sorted from the gauge farthest below its offset to the one farthest above it, beneath every such pass along time. Where every gauge on a pass sits off its offset together, the error most likely lies with the pass, whereas where one gauge sits apart from the rest on every pass, the likely cause is an error in that gauge's own datum. Pressing a gauge's bar picks that gauge for every figure on the page, and `mise run data:compare` regenerates the table the figure draws.

## The Spread of the Errors

The figure below measures how widely SWOT's errors spread across every gauge under four conditions, each in a panel of its own on a log axis, and `mise run data:measure` regenerates the table it draws. Each panel draws the spread with the product's last correction applied and left out, beside a dotted line at the spread of every good sample pooled, so a bin above its line marks a condition where SWOT scatters more than it does overall. A sample's error is SWOT less the gauge at the same instant, which cancels the tide both record, so what remains is SWOT's own error beside the gauge's and the water's difference across the up to 5 km between them.

1. Each sample's height *h* above the mean sea surface reads, on Level 3, $h = \mathrm{ssha} + \mathrm{dac} + \mathrm{tide} + \mathrm{internal} - \mathrm{load}$, where the anomaly already carries the calibration, and on Level 2, $h = \mathrm{ssh} - \mathrm{mss} - \mathrm{solid} - \mathrm{load} - \mathrm{pole}$, adding the crossover correction where it is applied
2. Its difference from the gauge *g* is $d_i = h_i - z_g(t_i)$, where $z_g(t_i)$ is the gauge's level on NAVD 88 interpolated to the sample's instant from readings no more than 30 minutes apart
3. Its error is $e_i = d_i - \operatorname{median}_{j \in g} d_j$, the median taken over the good samples at the gauge for the same product and correction, which takes out the gauge's datum and the mean sea surface's height above NAVD 88, both constant at a gauge, so the gauges pool
4. The errors of every gauge pool into the bins of one condition, counting only the samples the product flags as good, which on Level 3 means a `quality_flag` of good or eclipse, the two values the handbook recommends keeping (§2.5), and lying at least 1 m out to sea, a pass adding its samples to a bin only where it holds at least 5 there at one gauge, and a bin standing only where at least 4 passes reach it
5. The spread of a bin *b* is $\mathrm{MAD}_b = \operatorname{median}_{i \in b} \left| e_i - \operatorname{median}_{j \in b} e_j \right|$, so half the bin's samples sit within it of the bin's middle, and for errors that follow a normal curve the standard deviation is about 1.48 times it
6. The share of a bin's samples more than three of those deviations from its middle is the limit past which Lichtman and colleagues counted a gauge difference an outlier once its slope with the water level came out[^lichtman2025], whereas the share here is counted before any slope comes out, and each point names it beside its count of samples, passes, and gauges

## The Last Correction

An error in the satellite's known roll or in the radar's interferometric phase tilts SWOT's swaths, adding an error that grows linearly with distance from the ground track. Most of the correction built from SWOT's crossovers accounts for that tilt, beside a quadratic term common to both swaths and an offset and a linear term for each swath[^hay2025][^dibarboure2022]. Each product carries an estimate of that error as a correction of its own. On Level 3 it is `calibration`, which the [DUACS Level 3 handbook](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/handbook_duacs_SWOT_L3.pdf) estimates against the nadir altimeters (§2.4) and already applies to the anomaly (§6.1), so leaving it out takes it back off. On Level 2 it is `height_cor_xover`, which JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (JPL D-56407) computes from the crossovers of passes with one another and with the nadir altimeter and leaves for the user to add (§4.1.8).

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^aviso2024]: AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>
