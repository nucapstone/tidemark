# Statistics and Biases

Where a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the residual is the pass's height less the gauge's level, both on NAVD 88, and the `residuals` table summarizes each gauge's residuals by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) computes again from the passes and the series a fresh clone fetches and `mise run docs:render` writes here. What the screens remove and how certain the NAVD 88 offsets the catalog measures at Bar Harbor and Camp Ellis are follow them, then the four targets whose bias sits far below zero, each traced to the gauge's own published level. Each gauge's name opens [Offsets and Spreads](offsets.md) on that gauge.

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there measures SWOT and the mismatch between where the two read the water, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

### At the Anchors

<!-- tidemark-statistics-anchors -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 163 | 2 | 3.5 | 3.9 | 5.2 | 4.2 | 3.0 | 2.6 | 0.999 |
| [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 135 | 1 | 1.9 | 5.8 | 6.1 | 4.8 | 1.9 | 4.2 | 0.999 |
| [Eastport](offsets.md?gauge=NWLON_8410140) | 112 | 2 | 0.4 | 5.8 | 5.7 | 4.6 | 1.1 | 3.7 | 1.000 |
| [Portland](offsets.md?gauge=NWLON_8418150) | 162 | 2 | 6.2 | 4.2 | 7.5 | 6.5 | 5.9 | 2.6 | 0.999 |
| [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 160 | 5 | 4.2 | 5.3 | 6.8 | 5.3 | 3.3 | 3.3 | 0.999 |
| [Seavey Island](offsets.md?gauge=NWLON_8419870) | 112 | 0 | 2.7 | 13.7 | 13.9 | 11.8 | 2.9 | 10.4 | 0.992 |

<!-- /tidemark-statistics-anchors -->

### At the Targets

<!-- tidemark-statistics-targets -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 43 | 9 | 8.3 | 6.5 | 10.5 | 8.7 | 6.9 | 3.7 | 0.998 |
| [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 135 | 10 | 6.4 | 4.6 | 7.9 | 6.7 | 5.9 | 3.0 | 0.999 |
| [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 108 | 0 | 3.0 | 6.7 | 7.3 | 6.0 | 3.5 | 4.3 | 0.998 |
| [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 35 | 1 | 14.3 | 5.8 | 15.4 | 14.3 | 12.6 | 3.9 | 0.999 |
| [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 107 | 3 | 4.5 | 4.9 | 6.6 | 5.2 | 4.3 | 3.1 | 0.999 |
| [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 127 | 18 | −3.3 | 13.4 | 13.7 | 10.1 | −2.4 | 6.8 | 0.991 |
| [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 23 | 0 | 1.5 | 8.6 | 8.5 | 6.6 | 0.2 | 5.1 | 0.997 |
| [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 81 | 5 | −67.9 | 5.8 | 68.1 | 67.9 | −68.3 | 3.4 | 0.999 |
| [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 69 | 1 | 0.5 | 4.8 | 4.7 | 3.9 | 0.9 | 3.4 | 0.999 |
| [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 9 | 0 | −291.6 | 90.3 | 303.7 | 291.6 | −317.3 | 67.9 | 0.415 |
| [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 78 | 6 | 14.0 | 17.6 | 22.4 | 16.3 | 8.8 | 9.8 | 0.994 |
| [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 75 | 15 | 10.9 | 13.7 | 17.5 | 12.7 | 6.9 | 6.7 | 0.996 |
| [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 81 | 1 | 2.6 | 20.2 | 20.2 | 17.2 | 7.1 | 14.9 | 0.969 |
| [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 178 | 13 | 4.1 | 4.7 | 6.3 | 5.0 | 3.5 | 3.4 | 0.999 |
| [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 8 | 2 | 5.0 | 3.8 | 6.2 | 5.5 | 5.8 | 2.1 | 1.000 |
| [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 48 | 0 | −74.9 | 4.9 | 75.1 | 74.9 | −75.8 | 3.4 | 0.999 |
| [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 73 | 7 | −54.4 | 19.1 | 57.6 | 54.4 | −46.9 | 8.1 | 0.988 |

<!-- /tidemark-statistics-targets -->

## Screens and Uncertain Anchors

Over the days the passes span, every reading at the level the [`no_distance` screen](../methods/residuals.md#screening-the-readings) removes also fails a QARTOD test in the shipped series, so the `screens` table counts no such reading at any gauge. Wells, which NOAA removed on 2022-08-03, shows no row in the two statistics tables above or in [Every Gauge’s Offset](offsets.md#every-gauge-s-offset), since its record ends before SWOT's first pass over it.

Camp Ellis is marked as uncertain under [the rule on an anchor's offset](../methods/residuals.md#screening-the-readings), since [its monitoring location](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-432742070225401?f=html) at USGS gives the altitude of its gage datum as 0.0 ft above NAVD 88 within 4.3 ft, or 1.31 m, interpolated from a digital elevation model rather than surveyed, and [Every Gauge’s Offset](offsets.md#every-gauge-s-offset) brackets that offset. At Bar Harbor, the offset from mark `PE0281` differs from VDatum's by far less than the uncertainty VDatum gives its own, as the table of [The NAVD 88 Offset](../data/stations.md#the-navd-88-offset) shows.

The map below draws each gauge's spread, the median absolute deviation of its residuals, as a ring, and how far the screen moves their median as a disc inside it, beneath a disc in Apricot for each NAVD 88 offset whose uncertainty the catalog gives, each disc's area in proportion to its centimeters. We found every move inside its gauge's ring, whereas the uncertainty of Camp Ellis's offset reaches far past its own. Point at a gauge to read its numbers, and press it to set the page's filter on it.

## The Large Target Biases

The biases far below zero at Lindsey Brook, Stonington Harbor, Jordan's Pier, and Town Pier in Jonesport sit in each gauge's published level rather than in SWOT, since each gauge's level departs from a neighboring gauge's by about as much as its passes do. We compared each of these gauges with its neighbor over the hours both series hold across the days its passes span, as hourly means of the readings the screens keep, and found two causes in the records. Stonington Harbor, Jordan's Pier, and Jonesport publish levels well above NAVD 88 as the NOAA stations nearby read it, by a steady height at the first two and by one that steps down once at Jonesport, whereas Lindsey Brook publishes a level that does not follow the tide. The figure below sets each gauge's mean height above its neighbor beside its median height above SWOT, grouped by the cause, and [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the table it draws.

## Levels Published High

Stonington Harbor's hourly level averages 79.5 cm above Bar Harbor's over the hours the two share from 2025-06-09, and Jordan's Pier's averages 73.3 cm over the hours it shares with Bar Harbor from 2025-06-06, with Bar Harbor read on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Each difference varies by less than 2 cm across the quarters of its span, and each lies within 5 cm of the median residual the table gives the gauge, with the sign turned. The residuals at both gauges spread no wider than at the anchors, so each residual there is almost all the gauge's own share of [the residual's parts](../methods/comparison.md#the-residual-and-its-parts), $\epsilon_d - \epsilon_z$, the same at every pass.

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until that afternoon and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The passes show the same step, a median residual of −84.2 cm over the 20 passes the screen keeps before it and −43.7 cm over the 53 after it, with a standard deviation of 4.5 and 6.7 cm on either side. The bias the table gives Jonesport therefore averages the residuals on either side of the step, and the step makes up most of its standard deviation.

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it. Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.84 and 4.74 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −1.93 to 2.01 m over the same hours, and the hourly levels of the two correlate at −0.02. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table far below every other gauge's. The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass, and `mise run data:compare` regenerates the table it draws.
