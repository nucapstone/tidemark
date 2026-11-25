# Statistics and Biases

Where a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the residual is the pass's height less the gauge's level, both on NAVD 88, and the `residuals` table summarizes each gauge's residuals by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) computes again from the passes and the series a fresh clone fetches and `mise run docs:render` writes here. Each gauge's name opens [Offsets and Spreads](offsets.md) on that gauge.

<!-- tidemark-statistics-opened -->

What the screens remove and how certain the NAVD 88 offsets the catalog measures at Bar Harbor and Camp Ellis are follow the tables, then the 4 targets whose bias sits further below zero than the RMSD at any anchor, each traced to the gauge's own published level.

<!-- /tidemark-statistics-opened -->

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there carries every part [the residual](../methods/comparison.md#the-residual-and-its-parts) sums, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

### At the Anchors

<!-- tidemark-statistics-anchors -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 165 | 2 | 6.2 | 4.0 | 7.4 | 6.5 | 5.8 | 2.6 | 0.999 |
| [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 136 | 1 | 4.9 | 5.8 | 7.6 | 5.9 | 4.8 | 4.2 | 0.999 |
| [Eastport](offsets.md?gauge=NWLON_8410140) | 113 | 2 | 3.5 | 5.5 | 6.5 | 5.5 | 4.4 | 3.5 | 1.000 |
| [Portland](offsets.md?gauge=NWLON_8418150) | 163 | 2 | 8.7 | 4.2 | 9.7 | 8.8 | 8.5 | 2.6 | 0.999 |
| [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 160 | 6 | 6.7 | 5.2 | 8.4 | 7.1 | 5.9 | 3.1 | 0.999 |
| [Seavey Island](offsets.md?gauge=NWLON_8419870) | 113 | 0 | 5.2 | 13.6 | 14.5 | 12.1 | 5.6 | 10.4 | 0.992 |

<!-- /tidemark-statistics-anchors -->

### At the Targets

<!-- tidemark-statistics-targets -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 44 | 10 | 11.2 | 6.2 | 12.8 | 11.2 | 9.6 | 3.6 | 0.998 |
| [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 135 | 10 | 8.8 | 4.6 | 10.0 | 9.0 | 8.3 | 3.0 | 0.999 |
| [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 109 | 0 | 5.5 | 6.8 | 8.7 | 7.3 | 6.1 | 4.4 | 0.998 |
| [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 36 | 1 | 16.9 | 5.7 | 17.8 | 16.9 | 15.3 | 3.8 | 0.999 |
| [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 107 | 4 | 6.9 | 4.7 | 8.3 | 7.2 | 6.9 | 3.1 | 0.999 |
| [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 126 | 20 | 0.0 | 12.4 | 12.4 | 9.3 | 0.4 | 6.2 | 0.992 |
| [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 24 | 0 | 4.2 | 8.3 | 9.2 | 7.3 | 3.3 | 4.8 | 0.997 |
| [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 84 | 4 | −64.8 | 6.1 | 65.1 | 64.8 | −65.4 | 3.7 | 0.999 |
| [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 70 | 1 | 3.0 | 4.7 | 5.6 | 4.6 | 3.5 | 3.2 | 0.999 |
| [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 11 | 0 | −289.9 | 87.9 | 301.8 | 289.9 | −314.6 | 71.1 | 0.388 |
| [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 78 | 7 | 16.2 | 16.9 | 23.4 | 17.7 | 11.5 | 9.3 | 0.995 |
| [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 76 | 15 | 13.7 | 13.7 | 19.3 | 14.9 | 9.8 | 6.4 | 0.996 |
| [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 82 | 1 | 5.4 | 20.1 | 20.7 | 17.8 | 9.8 | 14.9 | 0.969 |
| [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 178 | 13 | 6.8 | 4.7 | 8.3 | 7.0 | 6.2 | 3.4 | 0.999 |
| [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 9 | 3 | 8.6 | 4.8 | 9.7 | 8.6 | 8.6 | 2.8 | 0.999 |
| [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 49 | 0 | −72.3 | 5.2 | 72.5 | 72.3 | −72.9 | 3.7 | 0.999 |
| [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 75 | 7 | −51.4 | 18.9 | 54.7 | 51.4 | −44.1 | 8.7 | 0.988 |

<!-- /tidemark-statistics-targets -->

## Screens and Uncertain Anchors

Over the days the passes span, every reading at the level the [`no_distance` screen](../methods/residuals.md#screening-the-readings) removes also fails a QARTOD test in the shipped series, so the `screens` table counts no such reading at any gauge. Wells, which NOAA removed on 2022-08-03, shows no row in the two statistics tables above or in [Every Gauge’s Offset](offsets.md#every-gauge-s-offset), since its record ends before SWOT's first pass over it.

Camp Ellis is marked as uncertain under [the rule on an anchor's offset](../methods/residuals.md#screening-the-readings), since [its monitoring location](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-432742070225401?f=html) at USGS gives the altitude of its gage datum as 0.0 ft above NAVD 88 within 4.3 ft, or 1.31 m, interpolated from a digital elevation model rather than surveyed, and [Every Gauge’s Offset](offsets.md#every-gauge-s-offset) brackets that offset. At Bar Harbor, the offset from mark `PE0281` differs from VDatum's by far less than the uncertainty VDatum gives its own, as the table of [The NAVD 88 Offset](../data/stations.md#the-navd-88-offset) shows.

The map below draws each gauge's spread, the median absolute deviation of its residuals, as a ring, and how far the screen moves their median as a disc inside it, beneath a disc in Apricot for each NAVD 88 offset whose uncertainty the catalog gives, each disc's area in proportion to its centimeters. We found every move inside its gauge's ring, whereas the uncertainty of Camp Ellis's offset reaches far past its own. Point at a gauge to read its numbers, and press it to set the page's filter on it.

## The Large Target Biases

<!-- tidemark-statistics-biased -->

The biases far below zero at Lindsey Brook in Rockland, Stonington Harbor, Jordan's Pier in Milbridge, and Town Pier in Jonesport sit in each gauge's published level rather than in SWOT, since each gauge's level departs from a neighboring gauge's by about as much as its passes do. We compared each of these gauges with its neighbor over the hours both series hold across the days its passes span, as hourly means of the readings the screens keep, and found the cause in each record. At Stonington Harbor, Jordan's Pier, and Town Pier, the published level sits well above NAVD 88 as the 2 NOAA CO-OPS stations nearby read it, by a steady height at Stonington Harbor and Jordan's Pier and by one that steps once at Town Pier, whereas at Lindsey Brook, the level does not follow the tide.

<!-- /tidemark-statistics-biased -->

The figure below sets each gauge's mean height above its neighbor beside its median height above SWOT, grouped by the cause, and [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the table it draws.

## Levels Published High

<!-- tidemark-statistics-published -->

Bar Harbor's hourly level sits on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Stonington Harbor's hourly level averages 79.7 cm above Bar Harbor's over the hours the two share from 2025-06-09. Jordan's Pier's hourly level averages 73.3 cm above Bar Harbor's over the hours the two share from 2025-06-06. Each difference varies by less than 2 cm across the quarters of its span, and each lies within 8 cm of the median residual the table gives the gauge, with the sign turned. The residuals at each gauge spread no wider than at the anchors.

<!-- /tidemark-statistics-published -->

<!-- tidemark-statistics-stepped -->

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until the step and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The passes show the same step, a median residual of −81.4 cm over the 20 passes the screen keeps before it and −40.8 cm over the 55 after it, with a standard deviation of 4.5 and 7.0 cm on either side. The bias the table gives Town Pier therefore averages the residuals on either side of the step, and the step makes up most of its standard deviation.

<!-- /tidemark-statistics-stepped -->

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it.

<!-- tidemark-statistics-brook -->

Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.84 and 4.74 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −1.93 to 2.01 m over the same hours, and the hourly levels of the two correlate at 0.00. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table at 0.388, below every other gauge's, the lowest of which is 0.969.

<!-- /tidemark-statistics-brook -->

The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass, and `mise run data:compare` regenerates the table it draws.
