# Offsets and Spreads

The residual, the offset, and the median anchor offset this page draws are those [The Residual and Its Parts](../methods/comparison.md#the-residual-and-its-parts) defines. Hay and colleagues measured an absolute bias of −10.3 mm in SWOT's heights against GNSS buoys in Bass Strait, SWOT reading low at every site, with a standard deviation of 33 mm across the residuals of every site pooled[^hay2025].

Every figure on this page reads the tables `tidemark compare` and `tidemark measure` ship, which [`mise run data:compare`](../reproduce/tasks.md#data) and [`mise run data:measure`](../reproduce/tasks.md#data) regenerate, each pass's height built as [From Samples to One Height](../methods/heights.md) sets out and paired with the gauge as [SWOT Against the Gauges](../methods/residuals.md) sets out. Each height is the median over a pass's samples within 5 km of the gauge, from AVISO's Level 3 Unsmoothed product[^aviso2024] where it reaches the gauge and from PO.DAAC's Level 2 Unsmoothed product[^swot2025] elsewhere, so no figure here draws a sample of either product itself. The filter at the foot of the window picks the gauge on a map of the coast and the pass on a calendar of the days the satellite came over it, as does a press on a gauge or a pass in any figure below that draws one gauge or one pass. Those figures follow that pick, and so does the page's address, so a link opens on the same gauge and pass and the browser's back button returns to the pick before.

## Every Gauge’s Offset

The figure below draws each gauge's offset as a point on the line of its median absolute deviation (*MAD*) over the passes the screen keeps, the anchors apart from the targets, against the survey's design goal of five centimeters[^baranes2026]. A sample counts toward a height only where it lies at least 1 m out to sea from the coastline, so a gauge upriver of where the coastline crosses the river's mouth, such as the one at the Verona Bridge in Bucksport, holds no pass.

## One Gauge, Pass by Pass

The figure below follows one gauge through every pass, in three charts. The first draws the gauge's level and SWOT's height on NAVD 88 at each pass, the second draws SWOT less the gauge beneath it, and the third piles every residual by value, with each pass the screen sets aside drawn as a cross. Its pills group the passes by year or by the way the satellite flew, and pressing a group's chip drops its passes from every chart and from the median the figure leads with. A dashed line marks the median of the passes the screen keeps in each group, the gauge's offset where the passes stand as one group. Pointing at a pass on either chart over time opens a card, which names the pass's day, cycle, pass number, and the way the satellite flew, above its height, the gauge's level, the residual, the median of its group where the passes group, the gauge's offset, and the median anchor offset, whose product and stream the line beneath the figure names. The card closes on how far SWOT reads above or below the gauge and the gauge's offset, and a press on any pass picks it for every figure on the page. `mise run data:compare` regenerates the table every chart draws.

## Portland, Pass by Pass

<!-- tidemark-offsets-portland -->

Portland is an agency anchor, so its offset measures SWOT itself. The passes the screen keeps read the water 7.7 cm above NOAA's gauge at their median, half of them within 2.1 cm of it, and 289 of the 323 sit above the gauge. The figure below draws NOAA's level at each of the 329 passes since July 2023, with the station's hourly level between them as a band. A thread runs from each pass in its window down to that pass's residual, and each pill spans the height's uncertainty. A second band covers half the kept passes, and a tick down the right edge marks every kept pass. [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the table the figure draws.

<!-- /tidemark-offsets-portland -->

## From Ellipsoid to Residual

The figure below traces the pass picked at the gauge picked from the ellipsoid to its residual, the staff placing the pass in the gauge's tide beside a telescope that magnifies each step from meters to centimeters. The height starts above the WGS 84 ellipsoid, moves into the NAD83(2011) frame, takes out the GEOID18 geoid height to stand on NAVD 88, and moves back to epoch 2010.0 by the land's motion beneath the gauge, before the gauge's level interpolated to the pass comes out. The height above the ellipsoid, the move into NAD83(2011), and the geoid height are each the median over the pass's samples of what that step adds, so the three need not add exactly to the height on NAVD 88 beneath them, whereas the land's motion moves the pass as a whole.

## One Pass Across the Gauges

The figure below takes the pass picked, or the pass of three gauges or more nearest it in time, and sets each gauge it crossed against that gauge's offset, the median of its residuals over the passes the screen keeps there, sorted from the gauge farthest below its offset to the one farthest above it, beneath every such pass along time. Where every gauge on a pass sits off its offset together, the error most likely lies with the pass, whereas where one gauge sits apart from the rest on every pass, the likely cause is an error in that gauge's own datum. A gauge where the screen sets the pass aside is drawn in the quiet ink and left out of the median the figure leads with. Pointing at a gauge's bar opens a card naming it as an anchor or a target beside its residual, the pass's height, the gauge's level, the median of the residuals of every gauge on the pass the screen keeps, and the median anchor offset, whose product and stream the line beneath the figure names. The card closes on how far SWOT reads above or below the gauge and that median. Pressing a gauge's bar picks that gauge for every figure on the page, pressing a pass along time picks that pass, and `mise run data:compare` regenerates the table the figure draws.

## The Spread of the Errors

The figure below measures how widely SWOT's errors spread across every gauge under four conditions, each in a panel of its own on a log axis. Each panel draws the spread with the product's last correction applied and left out, beside a dotted line at the spread of every good sample pooled, so a bin above its line marks a condition where SWOT scatters more than it does overall. A sample's error is SWOT less the gauge at the same instant, which cancels the tide both record, so what remains is SWOT's own error beside the gauge's and the water's difference across the up to 5 km between them.

1. Each sample's height *h* above the mean sea surface reads, on Level 3, $h = \mathrm{ssha} + \mathrm{dac} + \mathrm{tide} + \mathrm{internal} - \mathrm{load} + \mathrm{pole}_o$, where the anomaly already carries the calibration and $\mathrm{pole}_o$ is the ocean's part of the pole tide, and on Level 2, $h = \mathrm{ssh} - \mathrm{mss} - \mathrm{solid} - \mathrm{load} - \mathrm{pole}_b$, where $\mathrm{pole}_b$ is the body's part, adding the crossover correction where it is applied
2. Its difference from the gauge *g* is $d_i = h_i - z_g(t_i)$, where $z_g(t_i)$ is the gauge's level on NAVD 88 interpolated to the sample's instant from readings no more than 30 minutes apart
3. Its error is $e_i = d_i - \operatorname{median}_{j \in g} d_j$, the median taken over the good samples at the gauge for the same product and correction, from the passes the screen keeps there, which takes out the gauge's datum and the mean sea surface's height above NAVD 88, both constant at a gauge, so the gauges pool
4. The errors of every gauge pool into the bins of one condition, counting only the samples the product flags as good, by the quality rule [From Samples to One Height](../methods/heights.md) sets out, and lying at least 1 m out to sea, a pass adding its samples to a bin only where it holds at least 5 there at one gauge, and a bin standing only where at least 4 passes reach it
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
