# Statistics and Biases

Where a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the residual is the pass's height less the gauge's level, both on NAVD 88, and the `residuals` table summarizes each gauge's residuals by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) computes again from the passes and the series a fresh clone fetches and `mise run docs:render` writes here. Each gauge's name opens [Offsets and Spreads](offsets.md) on that gauge.

<!-- tidemark-statistics-opened -->

What the screens remove and how certain the NAVD 88 offsets the catalog measures at Bar Harbor and Camp Ellis are follow the tables, then the 4 targets whose bias sits further below zero than the RMSD at any anchor, each traced to the gauge's own published level.

<!-- /tidemark-statistics-opened -->

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there carries every part [the residual](../methods/comparison.md#the-residual-and-its-parts) sums, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

### At the Anchors

<!-- tidemark-statistics-anchors -->

| **Product** | **Stream** | **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Level 3 | Reprocessed | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 87 | 2 | 5.4 | 3.1 | 6.2 | 5.6 | 5.3 | 2.1 | 1.000 |
| Level 3 | Reprocessed | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 71 | 1 | 2.7 | 4.6 | 5.3 | 4.3 | 3.4 | 3.1 | 1.000 |
| Level 3 | Reprocessed | [Eastport](offsets.md?gauge=NWLON_8410140) | 57 | 1 | 3.8 | 5.2 | 6.4 | 5.3 | 4.3 | 3.8 | 1.000 |
| Level 3 | Reprocessed | [Portland](offsets.md?gauge=NWLON_8418150) | 84 | 1 | 7.8 | 3.8 | 8.6 | 7.8 | 7.7 | 2.1 | 0.999 |
| Level 3 | Reprocessed | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 79 | 7 | 5.0 | 4.3 | 6.6 | 5.6 | 5.0 | 2.4 | 0.999 |
| Level 3 | Reprocessed | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 58 | 0 | 3.6 | 13.7 | 14.1 | 11.7 | 2.0 | 11.5 | 0.992 |
| Level 3 | Forward | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 72 | 3 | 7.5 | 4.0 | 8.5 | 7.6 | 7.4 | 2.3 | 0.999 |
| Level 3 | Forward | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 61 | 0 | 7.9 | 5.8 | 9.7 | 8.1 | 8.0 | 3.9 | 0.999 |
| Level 3 | Forward | [Eastport](offsets.md?gauge=NWLON_8410140) | 50 | 0 | 3.0 | 5.6 | 6.3 | 5.5 | 4.5 | 3.1 | 1.000 |
| Level 3 | Forward | [Portland](offsets.md?gauge=NWLON_8418150) | 74 | 2 | 10.1 | 4.2 | 10.9 | 10.1 | 9.7 | 2.9 | 0.999 |
| Level 3 | Forward | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 77 | 0 | 8.9 | 5.7 | 10.6 | 9.0 | 8.5 | 4.1 | 0.998 |
| Level 3 | Forward | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 52 | 0 | 7.3 | 13.5 | 15.2 | 12.7 | 9.7 | 11.6 | 0.992 |
| Level 2 | Reprocessed | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 81 | 1 | 1.9 | 4.7 | 5.1 | 3.8 | 1.5 | 2.7 | 0.999 |
| Level 2 | Reprocessed | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 68 | 1 | −0.9 | 5.9 | 5.9 | 4.7 | −0.3 | 3.7 | 0.999 |
| Level 2 | Reprocessed | [Eastport](offsets.md?gauge=NWLON_8410140) | 60 | 1 | 0.0 | 6.7 | 6.7 | 5.3 | −0.4 | 4.4 | 0.999 |
| Level 2 | Reprocessed | [Portland](offsets.md?gauge=NWLON_8418150) | 82 | 2 | 4.2 | 4.1 | 5.8 | 4.8 | 4.1 | 2.5 | 0.999 |
| Level 2 | Reprocessed | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 79 | 5 | 2.2 | 5.9 | 6.2 | 4.8 | 2.5 | 2.7 | 0.998 |
| Level 2 | Reprocessed | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 56 | 0 | −0.1 | 14.9 | 14.7 | 12.8 | −1.8 | 13.4 | 0.992 |
| Level 2 | Forward | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 69 | 2 | 0.8 | 4.9 | 4.9 | 4.0 | 1.7 | 2.8 | 0.999 |
| Level 2 | Forward | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 56 | 1 | 0.4 | 4.9 | 4.9 | 4.2 | 1.1 | 3.8 | 0.999 |
| Level 2 | Forward | [Eastport](offsets.md?gauge=NWLON_8410140) | 50 | 0 | −1.7 | 8.0 | 8.1 | 6.6 | −2.7 | 5.0 | 0.999 |
| Level 2 | Forward | [Portland](offsets.md?gauge=NWLON_8418150) | 73 | 1 | 3.0 | 4.3 | 5.2 | 4.0 | 2.6 | 2.9 | 0.999 |
| Level 2 | Forward | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 76 | 0 | 2.1 | 6.3 | 6.6 | 5.3 | 2.6 | 4.0 | 0.998 |
| Level 2 | Forward | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 47 | 0 | 1.8 | 14.1 | 14.1 | 12.0 | 3.9 | 9.8 | 0.992 |

<!-- /tidemark-statistics-anchors -->

### At the Targets

<!-- tidemark-statistics-targets -->

| **Product** | **Stream** | **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Level 3 | Reprocessed | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 76 | 3 | 7.7 | 4.9 | 9.1 | 8.1 | 7.3 | 3.1 | 0.999 |
| Level 3 | Reprocessed | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 62 | 4 | 6.1 | 3.9 | 7.3 | 6.5 | 6.3 | 2.4 | 0.999 |
| Level 3 | Reprocessed | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 56 | 0 | 5.6 | 4.3 | 7.1 | 6.2 | 5.9 | 3.1 | 0.999 |
| Level 3 | Reprocessed | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 8 | 0 | 8.7 | 8.8 | 12.0 | 10.1 | 9.5 | 5.1 | 0.962 |
| Level 3 | Reprocessed | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 8 | 0 | 8.4 | 5.6 | 9.9 | 8.4 | 8.4 | 3.9 | 0.985 |
| Level 3 | Reprocessed | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 24 | 3 | 13.9 | 10.7 | 17.4 | 15.2 | 13.8 | 5.2 | 0.990 |
| Level 3 | Reprocessed | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 97 | 1 | 5.3 | 4.0 | 6.7 | 5.7 | 5.2 | 2.8 | 0.999 |
| Level 3 | Reprocessed | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 2 | 1 | −80.0 | 0.1 | 80.0 | 80.0 | −80.0 | 0.1 | 1.000 |
| Level 3 | Forward | [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 36 | 2 | 11.1 | 4.5 | 11.9 | 11.1 | 9.9 | 3.4 | 0.999 |
| Level 3 | Forward | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 59 | 4 | 10.2 | 4.3 | 11.1 | 10.2 | 9.9 | 3.3 | 0.999 |
| Level 3 | Forward | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 39 | 0 | 4.6 | 8.2 | 9.3 | 7.6 | 3.5 | 7.0 | 0.997 |
| Level 3 | Forward | [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 32 | 2 | 16.8 | 5.0 | 17.5 | 16.8 | 15.5 | 3.8 | 0.999 |
| Level 3 | Forward | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 49 | 2 | 8.8 | 4.4 | 9.9 | 8.8 | 8.6 | 2.9 | 0.999 |
| Level 3 | Forward | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 1 | 0 | −9.4 |  | 9.4 | 9.4 | −9.4 | 0.0 |  |
| Level 3 | Forward | [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 21 | 0 | 4.9 | 8.4 | 9.6 | 7.7 | 3.9 | 4.9 | 0.997 |
| Level 3 | Forward | [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 74 | 1 | −64.5 | 5.6 | 64.7 | 64.5 | −65.2 | 3.3 | 0.999 |
| Level 3 | Forward | [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 67 | 1 | 3.2 | 4.7 | 5.7 | 4.7 | 3.6 | 3.2 | 0.999 |
| Level 3 | Forward | [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 6 | 0 | −290.4 | 71.2 | 297.6 | 290.4 | −301.4 | 60.0 | 0.576 |
| Level 3 | Forward | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 5 | 1 | 7.2 | 4.1 | 8.1 | 7.2 | 7.8 | 1.2 | 0.999 |
| Level 3 | Forward | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 7 | 1 | 7.5 | 3.2 | 8.0 | 7.5 | 7.8 | 1.5 | 0.999 |
| Level 3 | Forward | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 29 | 0 | 6.2 | 23.1 | 23.5 | 20.4 | 12.4 | 17.5 | 0.953 |
| Level 3 | Forward | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 81 | 12 | 8.7 | 4.9 | 10.0 | 8.7 | 8.7 | 3.1 | 0.999 |
| Level 3 | Forward | [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 6 | 0 | 11.1 | 3.2 | 11.5 | 11.1 | 10.8 | 1.8 | 0.999 |
| Level 3 | Forward | [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 47 | 0 | −71.8 | 4.7 | 71.9 | 71.8 | −72.6 | 3.6 | 0.999 |
| Level 3 | Forward | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 55 | 18 | −42.4 | 11.1 | 43.8 | 42.4 | −40.6 | 4.7 | 0.996 |
| Level 2 | Reprocessed | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 67 | 8 | 5.2 | 3.8 | 6.4 | 5.4 | 5.0 | 2.3 | 0.999 |
| Level 2 | Reprocessed | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 63 | 1 | 2.6 | 5.2 | 5.8 | 4.5 | 2.6 | 3.6 | 0.999 |
| Level 2 | Reprocessed | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 55 | 1 | 1.9 | 3.6 | 4.0 | 3.0 | 0.8 | 2.4 | 0.999 |
| Level 2 | Reprocessed | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 66 | 6 | 1.1 | 17.9 | 17.8 | 12.6 | 0.7 | 9.3 | 0.983 |
| Level 2 | Reprocessed | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 41 | 2 | 19.3 | 18.6 | 26.7 | 20.1 | 11.9 | 10.1 | 0.996 |
| Level 2 | Reprocessed | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 36 | 7 | 14.4 | 14.5 | 20.3 | 15.0 | 8.5 | 4.9 | 0.997 |
| Level 2 | Reprocessed | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 31 | 1 | −1.4 | 24.8 | 24.4 | 19.5 | 2.8 | 17.9 | 0.968 |
| Level 2 | Reprocessed | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 88 | 3 | 1.2 | 4.5 | 4.6 | 3.8 | 1.6 | 3.0 | 0.999 |
| Level 2 | Reprocessed | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 3 | 0 | −85.4 | 4.7 | 85.5 | 85.4 | −86.6 | 2.7 | 1.000 |
| Level 2 | Forward | [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 41 | 10 | 4.5 | 5.5 | 7.0 | 5.5 | 4.0 | 3.6 | 0.999 |
| Level 2 | Forward | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 55 | 4 | 3.2 | 6.1 | 6.9 | 5.4 | 3.4 | 3.8 | 0.998 |
| Level 2 | Forward | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 42 | 0 | −2.2 | 7.6 | 7.8 | 6.4 | −1.5 | 5.8 | 0.997 |
| Level 2 | Forward | [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 34 | 2 | 9.0 | 3.4 | 9.6 | 9.0 | 8.7 | 2.3 | 1.000 |
| Level 2 | Forward | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 48 | 2 | 1.1 | 3.1 | 3.2 | 2.7 | 1.6 | 1.5 | 1.000 |
| Level 2 | Forward | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 62 | 11 | −0.1 | 10.0 | 9.9 | 7.8 | 0.4 | 5.7 | 0.994 |
| Level 2 | Forward | [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 23 | 0 | −0.3 | 7.9 | 7.7 | 5.7 | −0.5 | 4.0 | 0.997 |
| Level 2 | Forward | [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 78 | 4 | −72.1 | 5.8 | 72.3 | 72.1 | −72.0 | 3.5 | 0.999 |
| Level 2 | Forward | [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 63 | 5 | −2.9 | 4.2 | 5.1 | 3.9 | −2.6 | 2.3 | 0.999 |
| Level 2 | Forward | [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 11 | 0 | −294.3 | 86.8 | 305.7 | 294.3 | −314.4 | 71.0 | 0.394 |
| Level 2 | Forward | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 36 | 5 | 10.8 | 15.3 | 18.5 | 13.1 | 5.6 | 6.9 | 0.995 |
| Level 2 | Forward | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 39 | 7 | 12.2 | 15.5 | 19.6 | 14.2 | 6.6 | 6.2 | 0.995 |
| Level 2 | Forward | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 35 | 0 | 3.2 | 20.3 | 20.3 | 17.2 | 6.4 | 16.5 | 0.974 |
| Level 2 | Forward | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 74 | 11 | 1.8 | 4.7 | 5.0 | 4.0 | 1.6 | 3.2 | 0.999 |
| Level 2 | Forward | [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 9 | 3 | 3.1 | 5.1 | 5.7 | 5.0 | 3.4 | 3.5 | 0.999 |
| Level 2 | Forward | [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 46 | 0 | −78.2 | 4.1 | 78.3 | 78.2 | −78.8 | 3.0 | 0.999 |
| Level 2 | Forward | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 51 | 20 | −48.3 | 5.5 | 48.6 | 48.3 | −48.0 | 3.9 | 0.999 |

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

Bar Harbor's hourly level sits on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Stonington Harbor's hourly level averages 79.7 cm above Bar Harbor's over the hours the two share from 2025-06-09. Jordan's Pier's hourly level averages 73.3 cm above Bar Harbor's over the hours the two share from 2025-06-06. Each difference varies by less than 2 cm across the quarters of its span, and each lies, less the neighbor's own median residual, within 3 cm of the median residual the table gives the gauge, with the sign turned. The residuals at each gauge spread no wider than at the anchors, so each residual there is almost all the gauge's own share of [the residual's parts](../methods/comparison.md#the-residual-and-its-parts), $\epsilon_d - \epsilon_z$, the same at every pass.

<!-- /tidemark-statistics-published -->

<!-- tidemark-statistics-stepped -->

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until the step and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The passes show the same step, a median residual of −75.5 cm over the 4 passes the screen keeps before it and −40.2 cm over the 51 after it, with a standard deviation of 4.9 and 6.7 cm on either side. The bias the table gives Town Pier therefore averages the residuals on either side of the step, and the step makes up most of its standard deviation.

<!-- /tidemark-statistics-stepped -->

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it.

<!-- tidemark-statistics-brook -->

Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.84 and 4.74 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −1.93 to 2.01 m over the same hours, and the hourly levels of the two correlate at 0.00. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table at 0.576, below every other gauge's, the lowest of which is 0.953.

<!-- /tidemark-statistics-brook -->

The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass, and `mise run data:compare` regenerates the table it draws.
