# Statistics and Biases

The `residuals` table summarizes each gauge's residuals, which [The Residual and Its Parts](../methods/comparison.md#the-residual-and-its-parts) defines, by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) regenerates for every table and figure on this page, and `mise run docs:render` writes here. Each gauge's name opens [Offsets and Spreads](offsets.md) on that gauge.

<!-- tidemark-statistics-opened -->

What the screens remove and how certain the NAVD 88 offsets the catalog measures at Bar Harbor and Camp Ellis are follow the tables, then the 4 targets whose bias sits further below zero than the RMSD at any anchor.

<!-- /tidemark-statistics-opened -->

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there measures SWOT and the mismatch between where the two read the water, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

The drawing piles each gauge's kept passes by residual into a ridge, the middle half of them deeper and the bias marked by a tick, every ridge as tall as its own peak so a wide ridge marks a wide spread. The anchors and the targets near zero share one scale, whereas the four targets far below zero take a scale of their own. A press or a tab on a gauge lifts its ridge, flattens the rest, and sets its figures and its place on the coast in the bar above.

<!-- tidemark-statistics-tabled -->

The statistics at each anchor, every difference in centimeters to a tenth.

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 167 | 2 | 3.4 | 4.0 | 5.2 | 4.2 | 3.0 | 2.6 | 0.999 |
| [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 138 | 1 | 2.0 | 5.9 | 6.2 | 4.9 | 2.0 | 4.3 | 0.999 |
| [Eastport](offsets.md?gauge=NWLON_8410140) | 115 | 2 | 0.5 | 5.4 | 5.4 | 4.4 | 1.4 | 3.5 | 1.000 |
| [Portland](offsets.md?gauge=NWLON_8418150) | 166 | 2 | 6.2 | 4.3 | 7.5 | 6.5 | 6.0 | 2.6 | 0.999 |
| [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 164 | 5 | 4.4 | 5.4 | 7.0 | 5.5 | 3.5 | 3.4 | 0.999 |
| [Seavey Island](offsets.md?gauge=NWLON_8419870) | 110 | 4 | 3.1 | 5.1 | 5.9 | 4.7 | 3.4 | 3.2 | 0.999 |

The statistics at each target, every difference in centimeters to a tenth.

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 47 | 10 | 8.4 | 6.2 | 10.4 | 8.6 | 7.3 | 3.9 | 0.998 |
| [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 136 | 10 | 6.4 | 4.6 | 7.9 | 6.7 | 5.9 | 3.1 | 0.999 |
| [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 111 | 1 | 3.1 | 6.7 | 7.3 | 6.0 | 3.5 | 4.3 | 0.998 |
| [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 38 | 1 | 14.0 | 6.2 | 15.3 | 14.1 | 13.4 | 3.6 | 0.998 |
| [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 109 | 4 | 4.3 | 4.6 | 6.3 | 5.1 | 4.3 | 3.0 | 0.999 |
| [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 131 | 18 | −3.0 | 13.5 | 13.7 | 10.2 | −2.3 | 6.7 | 0.991 |
| [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 26 | 0 | 2.6 | 8.5 | 8.7 | 6.9 | 2.2 | 4.4 | 0.997 |
| [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 88 | 4 | −67.8 | 6.1 | 68.1 | 67.8 | −68.3 | 3.7 | 0.999 |
| [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 72 | 1 | 0.6 | 4.7 | 4.7 | 3.9 | 0.9 | 3.2 | 0.999 |
| [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 14 | 0 | −262.9 | 96.1 | 278.7 | 262.9 | −251.7 | 77.1 | 0.292 |
| [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 80 | 7 | 13.0 | 16.9 | 21.2 | 15.3 | 8.6 | 9.3 | 0.995 |
| [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 78 | 15 | 10.6 | 13.6 | 17.2 | 12.4 | 6.9 | 6.7 | 0.996 |
| [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 83 | 1 | 2.8 | 20.0 | 20.1 | 17.0 | 7.1 | 14.8 | 0.970 |
| [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 178 | 13 | 4.1 | 4.7 | 6.3 | 5.0 | 3.5 | 3.4 | 0.999 |
| [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 12 | 3 | 6.1 | 5.0 | 7.8 | 6.7 | 7.5 | 2.3 | 0.999 |
| [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 50 | 0 | −75.2 | 5.5 | 75.4 | 75.2 | −75.8 | 3.6 | 0.999 |
| [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 71 | 8 | −53.8 | 19.0 | 57.0 | 53.8 | −45.8 | 7.6 | 0.988 |

<!-- /tidemark-statistics-tabled -->

## Screens and Uncertain Anchors

Over the days the passes span, every reading at the level the [`no_distance` screen](../methods/residuals.md#screening-the-readings) removes also fails a QARTOD test[^baranes2026][^bushnell2021] in the shipped series, so the `screens` table counts no such reading at any gauge. Wells, which NOAA removed on 2022-08-03, shows no row in the two statistics tables above or in [Every Gauge’s Offset](offsets.md#every-gauge-s-offset), since its record ends before SWOT's first pass over it.

Camp Ellis is marked as uncertain under [the rule on an anchor's offset](../methods/residuals.md#screening-the-readings), since [its monitoring location](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-432742070225401?f=html) at USGS gives the altitude of its gage datum as 0.0 ft above NAVD 88 within 4.3 ft, or 1.31 m, interpolated from a digital elevation model rather than surveyed, and [Every Gauge’s Offset](offsets.md#every-gauge-s-offset) brackets that offset. At Bar Harbor, the offset from mark `PE0281` differs from VDatum's by far less than the uncertainty VDatum gives its own, as the table of [The NAVD 88 Offset](../data/stations.md#the-navd-88-offset) shows.

The map below draws each gauge's spread, the median absolute deviation of its residuals, as a ring, and how far the screen moves their median as a disc inside it, beneath a disc in Apricot for each NAVD 88 offset whose uncertainty the catalog gives, each disc's area in proportion to its centimeters. We found every move inside its gauge's ring, whereas the uncertainty of Camp Ellis's offset reaches far past its own. Point at a gauge to read its numbers, and press it to set the page's filter on it.

## The Large Target Biases

<!-- tidemark-statistics-biased -->

The biases far below zero at Stonington Harbor, Jordan's Pier in Milbridge, and Town Pier in Jonesport sit in each gauge's published level rather than in SWOT, since each gauge's level departs from a neighboring gauge's by about as much as its passes do, whereas no neighbor accounts for the bias at Lindsey Brook in Rockland. We compared each of these gauges with its neighbor over the hours both series hold across the days its passes span, as hourly means of the readings the screens keep, and found the cause in each record. At Stonington Harbor, Jordan's Pier, and Town Pier, the published level sits well above NAVD 88 as the 2 NOAA CO-OPS stations nearby read it, by a steady height at Stonington Harbor and Jordan's Pier and by one that steps once at Town Pier, whereas at Lindsey Brook, the level does not follow the tide.

<!-- /tidemark-statistics-biased -->

The figure below sets each gauge's mean height above its neighbor beside its median height above SWOT, grouped by the cause.

## Levels Published High

<!-- tidemark-statistics-published -->

Bar Harbor's hourly level sits on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Stonington Harbor's hourly level averages 79.8 cm above Bar Harbor's over the hours the two share from 2025-06-09. Jordan's Pier's hourly level averages 73.3 cm above Bar Harbor's over the hours the two share from 2025-06-06. Each difference varies by less than 2 cm across the quarters of its span, and each lies within 5 cm of the median residual the table gives the gauge, with the sign turned. The residuals at Jordan's Pier spread wider than at every anchor, whereas those at Stonington Harbor spread no wider than at the widest anchor, Cutler Farris Wharf, at 5.9 cm. The residual at Stonington Harbor is almost all the gauge's own share of [the residual's parts](../methods/comparison.md#the-residual-and-its-parts), $\epsilon_d - \epsilon_z$, the same at every pass.

<!-- /tidemark-statistics-published -->

<!-- tidemark-statistics-stepped -->

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until the step and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The passes show the same step, a median residual of −84.2 cm over the 19 passes the screen keeps before it and −43.3 cm over the 52 after it, with a standard deviation of 4.5 and 6.7 cm on either side. The bias the table gives Town Pier therefore averages the residuals on either side of the step, and the step makes up most of its standard deviation.

<!-- /tidemark-statistics-stepped -->

The level after the drop is not one level. Over the sparse winter of 2025-26 it rose about 15 cm, then fell about 20 cm from February to May 2026, so a window of 90 days either side of 2026-04-10 reads a second drop of about 16 cm though the daily means hold flat across that day. The record holds no winter before the drop, so the swing cannot yet be told from a second event, and `changes.toml` records none until a year on either side, or the operator, settles whether the spring decline is one.

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it.

<!-- tidemark-statistics-brook -->

Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.85 and 4.73 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −2.12 to 2.22 m over the same hours, and the hourly levels of the two correlate at 0.00. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table at 0.292, below every other gauge's, the lowest of which is 0.970.

<!-- /tidemark-statistics-brook -->

The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^bushnell2021]: Bushnell & Worthington 2021. "Manual for Real-Time Quality Control of Water Level Data : A Guide to Quality Control and Quality Assurance for Water Level Observations." *QARTOD ; Version 2.1*. <https://doi.org/10.25923/vpsx-dc82>
