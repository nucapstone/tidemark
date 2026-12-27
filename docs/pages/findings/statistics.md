# Statistics and Biases

The `residuals` table summarizes each gauge's residuals, which [The Residual and Its Parts](../methods/comparison.md#the-residual-and-its-parts) defines, by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) regenerates for every table and figure on this page, and `mise run docs:render` writes here. Each gauge's name opens [Offsets and Spreads](offsets.md) on that gauge.

<!-- tidemark-statistics-opened -->

What the screens remove and how certain the NAVD 88 offsets the catalog measures at Bar Harbor and Camp Ellis are follow the tables, then the 4 targets whose bias sits further below zero than the RMSD at any anchor.

<!-- /tidemark-statistics-opened -->

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there carries every part [the residual](../methods/comparison.md#the-residual-and-its-parts) sums, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

The drawing piles each gauge's kept passes by residual into a ridge, with the middle half of them drawn deeper and the bias marked by a tick. Every ridge stands as tall as its own peak, so a wide ridge marks a wide spread. The anchors and the targets near zero share one scale, whereas the targets far below zero take a scale of their own. A press or a tab on a gauge lifts its ridge, flattens the rest, and sets its figures and its place on the coast in the bar above.

<!-- tidemark-statistics-tabled -->

The statistics at each anchor, every difference in centimeters to a tenth.

| **Product** | **Stream** | **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Level 3 | Reprocessed | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 87 | 2 | 5.4 | 3.1 | 6.3 | 5.6 | 5.3 | 2.1 | 1.000 |
| Level 3 | Reprocessed | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 71 | 1 | 2.7 | 4.6 | 5.3 | 4.3 | 3.4 | 3.1 | 1.000 |
| Level 3 | Reprocessed | [Eastport](offsets.md?gauge=NWLON_8410140) | 57 | 1 | 3.8 | 5.2 | 6.4 | 5.4 | 4.3 | 3.8 | 1.000 |
| Level 3 | Reprocessed | [Portland](offsets.md?gauge=NWLON_8418150) | 84 | 1 | 7.8 | 3.8 | 8.6 | 7.8 | 7.7 | 2.1 | 0.999 |
| Level 3 | Reprocessed | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 79 | 7 | 5.0 | 4.3 | 6.6 | 5.7 | 5.1 | 2.4 | 0.999 |
| Level 3 | Reprocessed | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 55 | 3 | 4.0 | 4.4 | 5.9 | 5.0 | 4.3 | 2.6 | 0.999 |
| Level 3 | Forward | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 76 | 3 | 7.5 | 3.9 | 8.4 | 7.5 | 7.3 | 2.4 | 0.999 |
| Level 3 | Forward | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 64 | 0 | 7.9 | 5.7 | 9.7 | 8.2 | 8.0 | 3.9 | 0.999 |
| Level 3 | Forward | [Eastport](offsets.md?gauge=NWLON_8410140) | 52 | 0 | 3.1 | 5.6 | 6.3 | 5.5 | 4.5 | 3.3 | 1.000 |
| Level 3 | Forward | [Portland](offsets.md?gauge=NWLON_8418150) | 79 | 2 | 10.1 | 4.1 | 10.9 | 10.2 | 10.0 | 2.8 | 0.999 |
| Level 3 | Forward | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 82 | 0 | 9.3 | 5.8 | 10.9 | 9.4 | 9.2 | 4.4 | 0.998 |
| Level 3 | Forward | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 55 | 0 | 7.9 | 5.4 | 9.5 | 8.0 | 8.0 | 3.8 | 0.998 |
| Level 2 | Reprocessed | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 81 | 1 | 1.9 | 4.7 | 5.1 | 3.8 | 1.5 | 2.7 | 0.999 |
| Level 2 | Reprocessed | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 68 | 1 | −0.9 | 5.9 | 5.9 | 4.6 | −0.3 | 3.7 | 0.999 |
| Level 2 | Reprocessed | [Eastport](offsets.md?gauge=NWLON_8410140) | 60 | 1 | 0.0 | 6.7 | 6.7 | 5.3 | −0.4 | 4.4 | 0.999 |
| Level 2 | Reprocessed | [Portland](offsets.md?gauge=NWLON_8418150) | 82 | 2 | 4.2 | 4.1 | 5.8 | 4.8 | 4.1 | 2.5 | 0.999 |
| Level 2 | Reprocessed | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 79 | 5 | 2.3 | 5.9 | 6.2 | 4.8 | 2.5 | 2.7 | 0.998 |
| Level 2 | Reprocessed | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 55 | 1 | 0.0 | 5.7 | 5.6 | 4.6 | −0.3 | 4.1 | 0.999 |
| Level 2 | Forward | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 73 | 2 | 0.8 | 4.9 | 4.9 | 3.9 | 1.7 | 2.8 | 0.999 |
| Level 2 | Forward | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 59 | 1 | 0.3 | 4.9 | 4.9 | 4.2 | 0.7 | 3.9 | 1.000 |
| Level 2 | Forward | [Eastport](offsets.md?gauge=NWLON_8410140) | 52 | 0 | −1.6 | 7.9 | 8.0 | 6.5 | −2.4 | 5.1 | 0.999 |
| Level 2 | Forward | [Portland](offsets.md?gauge=NWLON_8418150) | 78 | 1 | 3.0 | 4.2 | 5.2 | 4.0 | 2.6 | 3.0 | 0.999 |
| Level 2 | Forward | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 81 | 0 | 2.1 | 6.2 | 6.5 | 5.2 | 2.1 | 4.2 | 0.998 |
| Level 2 | Forward | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 49 | 0 | 1.3 | 5.7 | 5.8 | 4.6 | 1.5 | 3.8 | 0.998 |

The statistics at each target, every difference in centimeters to a tenth.

| **Product** | **Stream** | **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Level 3 | Reprocessed | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 76 | 3 | 7.7 | 4.9 | 9.0 | 8.1 | 7.3 | 3.1 | 0.999 |
| Level 3 | Reprocessed | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 62 | 4 | 6.1 | 3.9 | 7.3 | 6.5 | 6.3 | 2.4 | 0.999 |
| Level 3 | Reprocessed | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 56 | 0 | 5.6 | 4.3 | 7.0 | 6.1 | 5.9 | 3.1 | 0.999 |
| Level 3 | Reprocessed | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 8 | 0 | 8.8 | 8.8 | 12.0 | 10.0 | 9.5 | 5.1 | 0.962 |
| Level 3 | Reprocessed | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 8 | 0 | 8.4 | 5.6 | 9.9 | 8.4 | 8.4 | 3.9 | 0.985 |
| Level 3 | Reprocessed | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 24 | 3 | 13.8 | 10.7 | 17.4 | 15.2 | 13.8 | 5.2 | 0.990 |
| Level 3 | Reprocessed | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 97 | 1 | 5.3 | 4.0 | 6.7 | 5.7 | 5.2 | 2.8 | 0.999 |
| Level 3 | Reprocessed | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 2 | 1 | −40.7 | 0.1 | 40.7 | 40.7 | −40.7 | 0.1 | 1.000 |
| Level 3 | Forward | [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 41 | 2 | 11.1 | 4.3 | 11.9 | 11.1 | 10.2 | 2.5 | 0.999 |
| Level 3 | Forward | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 61 | 5 | 10.3 | 4.3 | 11.2 | 10.3 | 10.0 | 3.4 | 0.999 |
| Level 3 | Forward | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 44 | 0 | 4.5 | 8.4 | 9.4 | 7.5 | 2.8 | 6.9 | 0.997 |
| Level 3 | Forward | [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 36 | 1 | 17.1 | 5.6 | 18.0 | 17.1 | 16.2 | 3.3 | 0.999 |
| Level 3 | Forward | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 51 | 3 | 8.5 | 3.9 | 9.4 | 8.5 | 8.6 | 2.6 | 0.999 |
| Level 3 | Forward | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 1 | 0 | −9.4 |  | 9.4 | 9.4 | −9.4 | 0.0 |  |
| Level 3 | Forward | [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 24 | 0 | 6.1 | 8.6 | 10.4 | 8.5 | 5.2 | 4.3 | 0.997 |
| Level 3 | Forward | [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 79 | 1 | −64.3 | 5.5 | 64.6 | 64.3 | −65.1 | 3.3 | 0.999 |
| Level 3 | Forward | [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 72 | 1 | 3.4 | 4.7 | 5.8 | 4.8 | 3.9 | 3.1 | 0.999 |
| Level 3 | Forward | [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 10 | 0 | −261.2 | 95.2 | 276.4 | 261.2 | −248.8 | 79.1 | 0.342 |
| Level 3 | Forward | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 7 | 0 | 9.5 | 5.4 | 10.8 | 9.5 | 9.1 | 2.3 | 0.998 |
| Level 3 | Forward | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 8 | 1 | 8.1 | 3.4 | 8.7 | 8.1 | 8.0 | 1.7 | 0.999 |
| Level 3 | Forward | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 30 | 0 | 6.6 | 22.8 | 23.4 | 20.4 | 13.4 | 18.4 | 0.953 |
| Level 3 | Forward | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 87 | 12 | 9.0 | 4.8 | 10.2 | 9.0 | 9.3 | 3.2 | 0.999 |
| Level 3 | Forward | [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 11 | 0 | 11.2 | 2.7 | 11.5 | 11.2 | 11.6 | 2.2 | 1.000 |
| Level 3 | Forward | [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 50 | 0 | −72.2 | 4.9 | 72.3 | 72.2 | −72.9 | 3.7 | 0.999 |
| Level 3 | Forward | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 73 | 0 | −41.0 | 6.7 | 41.6 | 41.0 | −41.6 | 4.7 | 0.998 |
| Level 2 | Reprocessed | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 67 | 8 | 5.2 | 3.8 | 6.4 | 5.4 | 5.0 | 2.3 | 0.999 |
| Level 2 | Reprocessed | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 63 | 1 | 2.6 | 5.2 | 5.8 | 4.4 | 2.6 | 3.6 | 0.999 |
| Level 2 | Reprocessed | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 55 | 1 | 1.9 | 3.6 | 4.0 | 3.0 | 0.8 | 2.4 | 0.999 |
| Level 2 | Reprocessed | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 66 | 6 | 1.1 | 18.0 | 17.8 | 12.6 | 0.7 | 9.3 | 0.983 |
| Level 2 | Reprocessed | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 41 | 2 | 19.3 | 18.6 | 26.7 | 20.1 | 12.0 | 10.1 | 0.996 |
| Level 2 | Reprocessed | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 36 | 7 | 14.4 | 14.5 | 20.3 | 15.0 | 8.5 | 4.9 | 0.997 |
| Level 2 | Reprocessed | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 31 | 1 | −1.4 | 24.8 | 24.4 | 19.5 | 2.8 | 17.9 | 0.968 |
| Level 2 | Reprocessed | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 88 | 3 | 1.2 | 4.5 | 4.6 | 3.8 | 1.6 | 3.0 | 0.999 |
| Level 2 | Reprocessed | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 3 | 0 | −46.1 | 4.7 | 46.2 | 46.1 | −47.3 | 2.7 | 1.000 |
| Level 2 | Forward | [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 47 | 10 | 4.4 | 5.3 | 6.8 | 5.3 | 4.0 | 3.4 | 0.999 |
| Level 2 | Forward | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 56 | 5 | 3.3 | 6.1 | 6.9 | 5.5 | 3.5 | 3.8 | 0.998 |
| Level 2 | Forward | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 45 | 0 | −2.2 | 8.1 | 8.3 | 6.8 | −2.2 | 5.9 | 0.997 |
| Level 2 | Forward | [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 37 | 2 | 8.5 | 3.5 | 9.2 | 8.5 | 7.8 | 2.6 | 1.000 |
| Level 2 | Forward | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 51 | 2 | 1.1 | 3.0 | 3.2 | 2.6 | 1.7 | 1.6 | 1.000 |
| Level 2 | Forward | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 67 | 11 | 0.7 | 10.5 | 10.4 | 8.2 | 1.0 | 6.0 | 0.994 |
| Level 2 | Forward | [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 26 | 0 | 0.2 | 7.9 | 7.8 | 5.9 | −0.3 | 4.7 | 0.997 |
| Level 2 | Forward | [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 83 | 4 | −72.3 | 5.6 | 72.5 | 72.3 | −72.4 | 3.4 | 0.999 |
| Level 2 | Forward | [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 67 | 5 | −2.9 | 4.2 | 5.1 | 3.9 | −2.6 | 2.3 | 0.999 |
| Level 2 | Forward | [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 17 | 0 | −261.8 | 93.6 | 277.1 | 261.8 | −278.2 | 80.3 | 0.273 |
| Level 2 | Forward | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 38 | 6 | 9.8 | 13.8 | 16.8 | 12.1 | 5.2 | 6.1 | 0.996 |
| Level 2 | Forward | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 42 | 7 | 12.1 | 15.4 | 19.4 | 14.0 | 6.3 | 6.8 | 0.996 |
| Level 2 | Forward | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 36 | 0 | 3.4 | 20.1 | 20.1 | 17.0 | 6.4 | 16.4 | 0.975 |
| Level 2 | Forward | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 84 | 11 | 2.2 | 4.8 | 5.2 | 4.2 | 1.7 | 3.1 | 0.999 |
| Level 2 | Forward | [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 15 | 3 | 3.2 | 4.5 | 5.4 | 4.3 | 2.3 | 2.0 | 0.999 |
| Level 2 | Forward | [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 49 | 0 | −78.6 | 4.4 | 78.8 | 78.6 | −79.1 | 3.1 | 0.999 |
| Level 2 | Forward | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 68 | 2 | −49.1 | 5.5 | 49.4 | 49.1 | −49.3 | 4.2 | 0.999 |

<!-- /tidemark-statistics-tabled -->

## Screens and Uncertain Anchors

Over the days the passes span, every reading at the level the [`no_distance` screen](../methods/residuals.md#screening-the-readings) removes also fails a QARTOD test[^baranes2026][^bushnell2021] in the shipped series, so the `screens` table counts no such reading at any gauge. Wells, which NOAA removed on 2022-08-03, shows no row in the two statistics tables above or in [Every Gauge’s Offset](offsets.md#every-gauge-s-offset), since its record ends before SWOT's first pass over it.

Camp Ellis is marked as uncertain under [the rule on an anchor's offset](../methods/residuals.md#screening-the-readings), since [its monitoring location](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-432742070225401?f=html) at USGS gives the altitude of its gage datum as 0.0 ft above NAVD 88 within 4.3 ft, or 1.31 m, interpolated from a digital elevation model rather than surveyed, and [Every Gauge’s Offset](offsets.md#every-gauge-s-offset) brackets that offset. At Bar Harbor, the offset from mark `PE0281` differs from VDatum's by far less than the uncertainty VDatum gives its own, as the table of [The NAVD 88 Offset](../data/stations.md#the-navd-88-offset) shows.

The map below draws each gauge's spread, the median absolute deviation of its residuals, as a ring, and how far the screen moves their median as a disc inside it, beneath a disc in Apricot for each NAVD 88 offset whose uncertainty the catalog gives, each disc's area in proportion to its centimeters. We found every move inside its gauge's ring, whereas the uncertainty of Camp Ellis's offset reaches far past its own. Point at a gauge to read its numbers, and press it to set the page's filter on it.

## The Large Target Biases

<!-- tidemark-statistics-biased -->

No neighbor accounts for the bias far below zero at Lindsey Brook in Rockland, Stonington Harbor, Jordan's Pier in Milbridge, and Town Pier in Jonesport. We compared each of these gauges with its neighbor over the hours both series hold across the days its passes span, as hourly means of the readings the screens keep, and found the cause in each record. At Stonington Harbor, Jordan's Pier, and Town Pier, the published level sits well above NAVD 88 as the 2 NOAA CO-OPS stations nearby read it, by a steady height at Stonington Harbor and Jordan's Pier and by one that steps once at Town Pier, whereas at Lindsey Brook, the level does not follow the tide.

<!-- /tidemark-statistics-biased -->

The figure below sets each gauge's mean height above its neighbor beside its median height above SWOT, grouped by the cause.

## Levels Published High

<!-- tidemark-statistics-published -->

Bar Harbor's hourly level sits on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Stonington Harbor's hourly level averages 80.3 cm above Bar Harbor's over the hours the two share from 2025-06-09. Jordan's Pier's hourly level averages 73.2 cm above Bar Harbor's over the hours the two share from 2025-06-06. Each difference varies by less than 4 cm across the quarters of its span, and each lies within 9 cm of the median residual the table gives the gauge, with the sign turned. The residuals at Stonington Harbor and Jordan's Pier spread no wider than at the widest anchor, Saco River at Camp Ellis near Saco, at 5.8 cm.

<!-- /tidemark-statistics-published -->

<!-- tidemark-statistics-stepped -->

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until the step and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The residuals level each reading before the step onto the level after it, down by 39.3 cm, which leaves a median residual of −43.5 cm over the 22 passes the screen keeps before the step and −40.2 cm over the 51 after it, 3.3 cm apart, with a standard deviation of 6.1 and 6.7 cm on either side.

<!-- /tidemark-statistics-stepped -->

<!-- tidemark-statistics-settled -->

The level after the drop holds near one height. Its monthly mean above Cutler Farris Wharf's stays between 47.5 and 50.0 cm from November 2025 through October 2026, apart from July at 55.3 cm. The 90 days after 2026-04-10 read 1.8 cm higher than the 90 days before, so `changes.toml` records the one step on 2025-10-20 and no second.

<!-- /tidemark-statistics-settled -->

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it.

<!-- tidemark-statistics-brook -->

Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.85 and 4.51 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −3.77 to 2.83 m over the same hours, and the hourly levels of the two correlate at 0.00. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table at 0.342, below every other gauge's, the lowest of which is 0.953.

<!-- /tidemark-statistics-brook -->

The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^bushnell2021]: Bushnell & Worthington 2021. "Manual for Real-Time Quality Control of Water Level Data : A Guide to Quality Control and Quality Assurance for Water Level Observations." *QARTOD ; Version 2.1*. <https://doi.org/10.25923/vpsx-dc82>
