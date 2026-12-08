# Statistics and Biases

Where a Surface Water and Ocean Topography (*SWOT*) pass crosses a gauge, the residual is the pass's height less the gauge's level, both on NAVD 88, and the `residuals` table summarizes each gauge's residuals by the statistics [Each Gauge's Statistics](../methods/comparison.md#each-gauge-s-statistics) sets out, every difference in centimeters over the passes the robust screen keeps. The tables below give those statistics as the comparison the package ships holds them, which [`mise run data:compare`](../reproduce/tasks.md#data) computes again from the passes and the series a fresh clone fetches and `mise run docs:render` writes here. Each gauge's name opens [Offsets and Spreads](offsets.md) on that gauge.

<!-- tidemark-statistics-opened -->

What the screens remove and how certain the NAVD 88 offsets the catalog measures at Bar Harbor and Camp Ellis are follow the tables, then the 5 targets whose bias sits further below zero than the RMSD at any anchor.

<!-- /tidemark-statistics-opened -->

## The Statistics at Each Gauge

The anchors are the NOAA stations and the USGS gauges whose vertical reference an agency established, so each residual there carries every part [the residual](../methods/comparison.md#the-residual-and-its-parts) sums, whereas each residual at a target also carries the error in the gauge's own sensor elevation and distance to water.

The drawing piles each gauge's kept passes by residual into a ridge, the middle half of them deeper and the bias marked by a tick, every ridge as tall as its own peak so a wide ridge marks a wide spread. The anchors and the targets near zero share one scale, whereas the four targets far below zero take a scale of their own. A press or a tab on a gauge lifts its ridge, flattens the rest, and sets its figures and its place on the coast in the bar above. [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the values it draws.

<!-- tidemark-statistics-tabled -->

The statistics at each anchor, every difference in centimeters to a tenth.

| **Product** | **Stream** | **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Level 3 | Reprocessed | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 87 | 2 | 5.4 | 3.1 | 6.2 | 5.6 | 5.3 | 2.1 | 1.000 |
| Level 3 | Reprocessed | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 71 | 1 | 2.7 | 4.6 | 5.3 | 4.3 | 3.4 | 3.1 | 1.000 |
| Level 3 | Reprocessed | [Eastport](offsets.md?gauge=NWLON_8410140) | 57 | 1 | 3.8 | 5.2 | 6.4 | 5.3 | 4.3 | 3.8 | 1.000 |
| Level 3 | Reprocessed | [Portland](offsets.md?gauge=NWLON_8418150) | 84 | 1 | 7.8 | 3.8 | 8.6 | 7.8 | 7.7 | 2.1 | 0.999 |
| Level 3 | Reprocessed | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 79 | 7 | 5.0 | 4.3 | 6.6 | 5.6 | 5.0 | 2.4 | 0.999 |
| Level 3 | Reprocessed | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 55 | 3 | 4.0 | 4.4 | 5.9 | 5.0 | 4.3 | 2.5 | 0.999 |
| Level 3 | Forward | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 72 | 3 | 7.5 | 4.0 | 8.5 | 7.6 | 7.4 | 2.3 | 0.999 |
| Level 3 | Forward | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 61 | 0 | 7.9 | 5.8 | 9.7 | 8.1 | 8.0 | 3.9 | 0.999 |
| Level 3 | Forward | [Eastport](offsets.md?gauge=NWLON_8410140) | 50 | 0 | 3.0 | 5.6 | 6.3 | 5.5 | 4.5 | 3.1 | 1.000 |
| Level 3 | Forward | [Portland](offsets.md?gauge=NWLON_8418150) | 74 | 2 | 10.1 | 4.2 | 10.9 | 10.1 | 9.7 | 2.9 | 0.999 |
| Level 3 | Forward | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 77 | 0 | 8.9 | 5.7 | 10.6 | 9.0 | 8.5 | 4.1 | 0.998 |
| Level 3 | Forward | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 52 | 0 | 7.6 | 5.4 | 9.3 | 7.8 | 7.8 | 3.9 | 0.998 |
| Level 2 | Reprocessed | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 1 | 0 | 0.3 |  | 0.3 | 0.3 | 0.3 | 0.0 |  |
| Level 2 | Reprocessed | [Eastport](offsets.md?gauge=NWLON_8410140) | 3 | 1 | 3.6 | 3.5 | 4.5 | 3.8 | 5.3 | 0.4 | 1.000 |
| Level 2 | Reprocessed | [Portland](offsets.md?gauge=NWLON_8418150) | 1 | 0 | 4.7 |  | 4.7 | 4.7 | 4.7 | 0.0 |  |
| Level 2 | Reprocessed | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 1 | 0 | −8.8 |  | 8.8 | 8.8 | −8.8 | 0.0 |  |
| Level 2 | Forward | [Bar Harbor](offsets.md?gauge=NWLON_8413320) | 3 | 0 | −2.0 | 2.4 | 2.8 | 2.1 | −1.7 | 2.0 | 1.000 |
| Level 2 | Forward | [Cutler Farris Wharf](offsets.md?gauge=NWLON_8411060) | 3 | 0 | −0.2 | 5.7 | 4.7 | 4.2 | 1.7 | 2.7 | 0.999 |
| Level 2 | Forward | [Eastport](offsets.md?gauge=NWLON_8410140) | 2 | 1 | 14.6 | 0.7 | 14.6 | 14.6 | 14.6 | 0.5 | 1.000 |
| Level 2 | Forward | [Portland](offsets.md?gauge=NWLON_8418150) | 3 | 0 | 3.1 | 3.0 | 3.9 | 3.1 | 2.5 | 2.1 | 0.999 |
| Level 2 | Forward | [Saco River at Camp Ellis near Saco](offsets.md?gauge=USGS_tide_Saco_ME) | 3 | 0 | 6.4 | 3.2 | 6.9 | 6.4 | 6.2 | 2.9 | 0.999 |
| Level 2 | Forward | [Seavey Island](offsets.md?gauge=NWLON_8419870) | 2 | 0 | 5.6 | 1.4 | 5.7 | 5.6 | 5.6 | 1.0 | 1.000 |

The statistics at each target, every difference in centimeters to a tenth.

| **Product** | **Stream** | **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Level 3 | Reprocessed | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 76 | 3 | 7.7 | 4.9 | 9.1 | 8.1 | 7.3 | 3.1 | 0.999 |
| Level 3 | Reprocessed | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 62 | 4 | 6.1 | 3.9 | 7.3 | 6.5 | 6.3 | 2.4 | 0.999 |
| Level 3 | Reprocessed | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 56 | 0 | 5.6 | 4.3 | 7.1 | 6.2 | 5.9 | 3.1 | 0.999 |
| Level 3 | Reprocessed | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 8 | 0 | 8.7 | 8.8 | 12.0 | 10.1 | 9.5 | 5.1 | 0.962 |
| Level 3 | Reprocessed | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 8 | 0 | 8.4 | 5.6 | 9.9 | 8.4 | 8.4 | 3.9 | 0.985 |
| Level 3 | Reprocessed | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 24 | 3 | 13.9 | 10.7 | 17.4 | 15.2 | 13.8 | 5.2 | 0.990 |
| Level 3 | Reprocessed | [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 97 | 1 | 5.3 | 4.0 | 6.7 | 5.7 | 5.2 | 2.8 | 0.999 |
| Level 3 | Reprocessed | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 2 | 1 | −40.7 | 0.1 | 40.7 | 40.7 | −40.7 | 0.1 | 1.000 |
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
| Level 3 | Forward | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 73 | 0 | −41.1 | 6.7 | 41.6 | 41.1 | −41.6 | 4.7 | 0.999 |
| Level 2 | Reprocessed | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 1 | 0 | −10.5 |  | 10.5 | 10.5 | −10.5 | 0.0 |  |
| Level 2 | Reprocessed | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 1 | 0 | −84.5 |  | 84.5 | 84.5 | −84.5 | 0.0 |  |
| Level 2 | Reprocessed | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 66 | 6 | 1.1 | 17.9 | 17.8 | 12.6 | 0.7 | 9.3 | 0.983 |
| Level 2 | Reprocessed | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 34 | 1 | 24.3 | 20.3 | 31.5 | 24.8 | 21.0 | 14.9 | 0.993 |
| Level 2 | Reprocessed | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 34 | 1 | 24.8 | 21.4 | 32.6 | 25.2 | 17.3 | 12.9 | 0.994 |
| Level 2 | Reprocessed | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 12 | 1 | −8.0 | 21.1 | 21.7 | 19.3 | −14.1 | 12.0 | 0.981 |
| Level 2 | Forward | [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 15 | 1 | 31.8 | 55.1 | 62.1 | 48.0 | 14.1 | 45.6 | 0.924 |
| Level 2 | Forward | [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 2 | 0 | −164.7 | 247.4 | 240.2 | 174.9 | −164.7 | 174.9 | −1.000 |
| Level 2 | Forward | [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 3 | 1 | −7.7 | 3.8 | 8.3 | 7.7 | −8.1 | 3.3 | 0.998 |
| Level 2 | Forward | [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 3 | 0 | 14.4 | 7.5 | 15.6 | 14.4 | 12.6 | 4.8 | 0.991 |
| Level 2 | Forward | [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 2 | 1 | 0.4 | 0.9 | 0.7 | 0.6 | 0.4 | 0.6 | 1.000 |
| Level 2 | Forward | [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 61 | 11 | 0.0 | 10.1 | 10.0 | 7.9 | 0.9 | 5.6 | 0.994 |
| Level 2 | Forward | [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | 3 | 0 | −0.2 | 7.3 | 6.0 | 5.2 | 1.0 | 5.4 | 0.990 |
| Level 2 | Forward | [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 10 | 3 | −65.8 | 13.0 | 66.9 | 65.8 | −70.2 | 3.4 | 0.993 |
| Level 2 | Forward | [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 2 | 1 | −2.8 | 0.9 | 2.9 | 2.8 | −2.8 | 0.6 | 1.000 |
| Level 2 | Forward | [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | 5 | 0 | −288.9 | 113.9 | 306.4 | 288.9 | −314.4 | 82.8 | 0.423 |
| Level 2 | Forward | [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 32 | 3 | 15.5 | 19.8 | 24.9 | 18.1 | 8.6 | 11.1 | 0.992 |
| Level 2 | Forward | [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 37 | 2 | 21.6 | 24.2 | 32.2 | 23.7 | 14.2 | 11.2 | 0.990 |
| Level 2 | Forward | [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 12 | 0 | 9.9 | 13.9 | 16.6 | 13.3 | 8.6 | 8.1 | 0.988 |
| Level 2 | Forward | [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 6 | 0 | 5.9 | 56.2 | 51.6 | 37.4 | 5.6 | 25.8 | 0.809 |
| Level 2 | Forward | [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 2 | 0 | −83.7 | 2.7 | 83.7 | 83.7 | −83.7 | 1.9 | 1.000 |
| Level 2 | Forward | [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | 2 | 1 | 26.8 | 2.7 | 26.8 | 26.8 | 26.8 | 1.9 | 1.000 |

<!-- /tidemark-statistics-tabled -->

## Screens and Uncertain Anchors

Over the days the passes span, every reading at the level the [`no_distance` screen](../methods/residuals.md#screening-the-readings) removes also fails a QARTOD test in the shipped series, so the `screens` table counts no such reading at any gauge. Wells, which NOAA removed on 2022-08-03, shows no row in the two statistics tables above or in [Every Gauge’s Offset](offsets.md#every-gauge-s-offset), since its record ends before SWOT's first pass over it.

Camp Ellis is marked as uncertain under [the rule on an anchor's offset](../methods/residuals.md#screening-the-readings), since [its monitoring location](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-432742070225401?f=html) at USGS gives the altitude of its gage datum as 0.0 ft above NAVD 88 within 4.3 ft, or 1.31 m, interpolated from a digital elevation model rather than surveyed, and [Every Gauge’s Offset](offsets.md#every-gauge-s-offset) brackets that offset. At Bar Harbor, the offset from mark `PE0281` differs from VDatum's by far less than the uncertainty VDatum gives its own, as the table of [The NAVD 88 Offset](../data/stations.md#the-navd-88-offset) shows.

The map below draws each gauge's spread, the median absolute deviation of its residuals, as a ring, and how far the screen moves their median as a disc inside it, beneath a disc in Apricot for each NAVD 88 offset whose uncertainty the catalog gives, each disc's area in proportion to its centimeters. We found every move inside its gauge's ring, whereas the uncertainty of Camp Ellis's offset reaches far past its own. Point at a gauge to read its numbers, and press it to set the page's filter on it.

## The Large Target Biases

<!-- tidemark-statistics-biased -->

The bias far below zero at Lindsey Brook in Rockland sits in the gauge's published level rather than in SWOT, since the gauge's level departs from a neighboring gauge's by about as much as its passes do, whereas no neighbor accounts for the bias at Stonington Harbor, Jordan's Pier in Milbridge, Town Pier in Jonesport, and Fore River in Portland. We compared each of these gauges with its neighbor over the hours both series hold across the days its passes span, as hourly means of the readings the screens keep, and found the cause in each record. At Stonington Harbor, Jordan's Pier, and Town Pier, the published level sits well above NAVD 88 as the 2 NOAA CO-OPS stations nearby read it, by a steady height at Stonington Harbor and Jordan's Pier and by one that steps once at Town Pier, whereas at Lindsey Brook, the level does not follow the tide.

<!-- /tidemark-statistics-biased -->

The figure below sets each gauge's mean height above its neighbor beside its median height above SWOT, grouped by the cause, and [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the table it draws.

## Levels Published High

<!-- tidemark-statistics-published -->

Bar Harbor's hourly level sits on NAVD 88 through [its offset from mark `PE0281`](../data/stations.md#the-navd-88-offset). Stonington Harbor's hourly level averages 79.7 cm above Bar Harbor's over the hours the two share from 2025-06-09. Jordan's Pier's hourly level averages 73.3 cm above Bar Harbor's over the hours the two share from 2025-06-06. Each difference varies by less than 2 cm across the quarters of its span, and each lies within 9 cm of the median residual the table gives the gauge, with the sign turned. The residuals at Jordan's Pier spread wider than at every anchor, whereas those at Stonington Harbor spread no wider than at the widest anchor, Eastport, at 5.2 cm.

<!-- /tidemark-statistics-published -->

<!-- tidemark-statistics-stepped -->

Town Pier in Jonesport sat the same way above NAVD 88 until 2025-10-20, when its level dropped by 39.3 cm. Its hourly level averages 88.8 cm above Cutler Farris Wharf's from its first pass on 2025-04-17 until the step and 49.5 cm after it, and its readings between 15:27 and 16:28 UTC on 2025-10-20 fail QARTOD tests. The residuals level each reading before the step onto the level after it, down by 39.3 cm, which leaves a median residual of −43.6 cm over the 22 passes the screen keeps before the step and −40.2 cm over the 51 after it, 3.3 cm apart, with a standard deviation of 6.1 and 6.7 cm on either side.

<!-- /tidemark-statistics-stepped -->

The level after the drop is not one level. Over the sparse winter of 2025-26 it rose about 15 cm, then fell about 20 cm from February to May 2026, so a window of 90 days either side of 2026-04-10 reads a second drop of about 16 cm though the daily means hold flat across that day. The record holds no winter before the drop, so the swing cannot yet be told from a second event, and `changes.toml` records none until a year on either side, or the operator, settles whether the spring decline is one.

## The Brook Against the Harbor

Lindsey Brook's gauge sits at the culvert where the brook runs under Main Street in Rockland, as [its record on NERACOOS](https://data.neracoos.org/erddap/info/brown_tide_ME_RLB/index.html) describes it.

<!-- tidemark-statistics-brook -->

Over the hours from its first pass on 2026-09-19, nine of its hourly levels in ten sit between 2.84 and 4.74 m, whereas the Rockland Public Landing, 0.6 km away, ranges from −1.93 to 2.01 m over the same hours, and the hourly levels of the two correlate at 0.00. The passes at Lindsey Brook read the harbor's surface, as they do at the public landing, so each residual there is the harbor's level less the brook's, almost all the mismatch $\epsilon_m$ in where the two read the water, which sets its correlation in the table at 0.576, below every other gauge's, the lowest of which is 0.953.

<!-- /tidemark-statistics-brook -->

The figure below sets the brook's level against the landing's hour by hour, beside SWOT's height at each pass, and `mise run data:compare` regenerates the table it draws.
