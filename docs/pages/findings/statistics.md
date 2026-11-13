# Statistics and Biases

Where a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the residual is the pass's height less the gauge's level, both on NAVD 88, and the `residuals` table summarizes each gauge's residuals by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) computes again from the passes and the series a fresh clone fetches and `mise run docs:render` writes here.

<!-- tidemark-statistics-opened -->

The 4 targets whose bias sits further below zero than the RMSD at any anchor follow the tables.

<!-- /tidemark-statistics-opened -->

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there measures SWOT and the mismatch between where the two read the water, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

### At the Anchors

<!-- tidemark-statistics-anchors -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| Bar Harbor | 164 | 2 | 3.4 | 4.0 | 5.2 | 4.2 | 2.9 | 2.5 | 0.999 |
| Cutler Farris Wharf | 136 | 1 | 2.0 | 5.8 | 6.1 | 4.8 | 1.9 | 4.2 | 0.999 |
| Eastport | 113 | 2 | 0.4 | 5.7 | 5.7 | 4.6 | 1.1 | 3.6 | 1.000 |
| Portland | 162 | 2 | 6.2 | 4.2 | 7.5 | 6.4 | 5.9 | 2.6 | 0.999 |
| Saco River at Camp Ellis near Saco | 160 | 5 | 4.2 | 5.3 | 6.8 | 5.3 | 3.3 | 3.2 | 0.999 |
| Seavey Island | 112 | 0 | 2.7 | 13.7 | 13.9 | 11.8 | 2.9 | 10.4 | 0.992 |

<!-- /tidemark-statistics-anchors -->

### At the Targets

<!-- tidemark-statistics-targets -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| Apprenticeshop, Rockland | 43 | 9 | 8.3 | 6.5 | 10.5 | 8.7 | 6.9 | 3.7 | 0.998 |
| Cape Neddick River at Shore Road, York | 135 | 10 | 6.4 | 4.6 | 7.9 | 6.7 | 5.9 | 3.0 | 0.999 |
| Chebeague Island | 108 | 0 | 3.0 | 6.7 | 7.3 | 6.0 | 3.5 | 4.3 | 0.998 |
| Damariscotta River, East Boothbay | 35 | 1 | 14.5 | 5.5 | 15.5 | 14.5 | 12.7 | 3.7 | 0.999 |
| Department of Marine Resources, Boothbay Harbor | 106 | 4 | 4.4 | 4.6 | 6.3 | 5.1 | 4.3 | 3.0 | 0.999 |
| Fore River, Portland | 127 | 18 | −3.3 | 13.4 | 13.7 | 10.1 | −2.4 | 6.8 | 0.991 |
| Fort Popham, Phippsburg | 23 | 0 | 1.6 | 8.5 | 8.5 | 6.5 | 0.2 | 5.1 | 0.997 |
| Jordan's Pier, Milbridge | 82 | 5 | −68.0 | 5.9 | 68.2 | 68.0 | −68.4 | 3.5 | 0.999 |
| Kennebunkport | 69 | 1 | 0.5 | 4.8 | 4.7 | 3.9 | 0.9 | 3.4 | 0.999 |
| Lindsey Brook, Rockland | 9 | 0 | −291.6 | 90.3 | 303.7 | 291.6 | −317.3 | 67.9 | 0.415 |
| Machias, radar | 78 | 7 | 13.3 | 16.9 | 21.4 | 15.6 | 8.6 | 9.3 | 0.995 |
| Machias, ultrasonic | 76 | 15 | 10.8 | 13.7 | 17.4 | 12.6 | 6.9 | 6.4 | 0.996 |
| Maine Maritime Museum, Bath | 81 | 1 | 2.6 | 20.2 | 20.2 | 17.2 | 7.1 | 14.9 | 0.969 |
| Port Clyde, St. George | 178 | 13 | 4.1 | 4.7 | 6.3 | 5.0 | 3.5 | 3.4 | 0.999 |
| Rockland Public Landing, Rockland | 8 | 2 | 5.0 | 3.8 | 6.2 | 5.5 | 5.8 | 2.1 | 1.000 |
| Stonington Harbor | 48 | 0 | −74.9 | 4.9 | 75.1 | 74.9 | −75.8 | 3.4 | 0.999 |
| Town Pier, Jonesport | 74 | 7 | −54.3 | 19.0 | 57.5 | 54.3 | −46.5 | 7.6 | 0.988 |

<!-- /tidemark-statistics-targets -->

## The Large Target Biases

<!-- tidemark-statistics-biased -->

The biases far below zero at Lindsey Brook in Rockland, Stonington Harbor, Jordan's Pier in Milbridge, and Town Pier in Jonesport sit in each gauge's published level rather than in SWOT, since each gauge's level departs from a neighboring gauge's by about as much as its passes do. We compared each of these gauges with its neighbor over the hours both series hold across the days its passes span, as hourly means of the readings the screens keep, and found the cause in each record. At Stonington Harbor, Jordan's Pier, and Town Pier, the published level sits well above NAVD 88 as the 2 NOAA CO-OPS stations nearby read it, by a steady height at Stonington Harbor and Jordan's Pier and by one that steps once at Town Pier, whereas at Lindsey Brook, the level does not follow the tide.

<!-- /tidemark-statistics-biased -->

The figure below sets each gauge's mean height above its neighbor beside its median height above SWOT, grouped by the cause, and [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the table it draws.

## Levels Published High

<!-- tidemark-statistics-published -->

Bar Harbor's hourly level sits on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Stonington Harbor's hourly level averages 79.5 cm above Bar Harbor's over the hours the two share from 2025-06-09. Jordan's Pier's hourly level averages 73.3 cm above Bar Harbor's over the hours the two share from 2025-06-06. Each difference varies by less than 2 cm across the quarters of its span, and each lies within 5 cm of the median residual the table gives the gauge, with the sign turned. The residuals at each gauge spread no wider than at the anchors, so each residual there is almost all the gauge's own share of [the residual's parts](../methods/comparison.md#the-residual-and-its-parts), $\epsilon_d - \epsilon_z$, the same at every pass.

<!-- /tidemark-statistics-published -->

<!-- tidemark-statistics-stepped -->

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until the step and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The passes show the same step, a median residual of −84.2 cm over the 20 passes the screen keeps before it and −43.6 cm over the 54 after it, with a standard deviation of 4.5 and 6.7 cm on either side. The bias the table gives Town Pier therefore averages the residuals on either side of the step, and the step makes up most of its standard deviation.

<!-- /tidemark-statistics-stepped -->

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it.

<!-- tidemark-statistics-brook -->

Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.84 and 4.74 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −1.93 to 2.01 m over the same hours, and the hourly levels of the two correlate at −0.02. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table at 0.415, below every other gauge's, the lowest of which is 0.969.

<!-- /tidemark-statistics-brook -->

The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass, and `mise run data:compare` regenerates the table it draws.
