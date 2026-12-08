# The Tide at Each Gauge

The tide makes up most of a Maine gauge's water level, so separating it from the rest of the record gives a reading of the gauge at a pass instant that no outage between two readings interrupts. ***Tidemark*** fits each gauge's tide from its own record by harmonic analysis through [UTide](https://pypi.org/project/UTide/), whose documentation, the report [Codiga (2011)](https://www.po.gso.uri.edu/~codiga/utide/2011Codiga-UTide-Report.pdf), sets out its method for a series with gaps, and [The Tide's Reading](../methods/residuals.md#the-tide-s-reading) sets out the fit and the reading it gives. This page checks the fit at the NOAA stations against the constants NOAA publishes, measures the error a record as short as a low-cost gauge's adds, sets the tide's reading across a gap beside the straight line between two readings, and sets the fit against the FES tide at each pass. [`mise run data:compare`](../reproduce/tasks.md#data) computes every table here again from the series a fresh clone fetches, and [`mise run docs:render`](../reproduce/tasks.md#docs) writes each number.

## The Tide's Constituents

Harmonic analysis treats the tide as the sum of steady waves, the **constituents**, each set by one regular motion of the moon or the sun and so carrying a period known in advance. The fit finds each wave's height, its **amplitude**, and its timing, its **Greenwich phase lag**, the delay in degrees from the moment the moon or the sun passes over Greenwich to the wave's peak at the gauge. This page checks the five constituents below, which make up most of the tide on the Maine coast.

| **Constituent** | **Set By** | **Period** |
|---|---|---|
| M2 | *The moon, twice a day, the largest wave on this coast* | 12.42 h |
| S2 | *The sun, twice a day* | 12.00 h |
| N2 | *The moon's changing distance from the earth* | 12.66 h |
| K1 | *The moon and the sun together, once a day* | 23.93 h |
| O1 | *The moon, once a day* | 25.82 h |

## Against NOAA's Constants

NOAA publishes the amplitude and the Greenwich phase lag of each constituent at each of its stations through the CO-OPS Metadata API[^coops2026], computed over the calendar years its own harmonic analysis names. We fit each of those years at each NOAA station on the Maine coast, averaged the constituents across the years as vectors, and set M2, S2, N2, K1, and O1 against NOAA's.

<!-- tidemark-tides-matched -->

Over the 5 to 6 calendar years NOAA's analysis spans at each of Bar Harbor, Cutler Farris Wharf, Eastport, Portland, Seavey Island, and Wells, the fit's amplitude of each constituent sits within 6.5 mm of NOAA's and its Greenwich phase lag within 1.1°.

<!-- /tidemark-tides-matched -->

The table gives each amplitude in centimeters beside its difference from NOAA's in millimeters, and each phase lag in degrees beside its difference from NOAA's. The drawing turns the five waves at one station on five dials, the fit's hand over NOAA's, and sums them into the tide a recorder draws beneath, with the fit's tide less NOAA's at its foot. The number at each station along the coast is the most that difference reaches over a lunar month, in millimeters. A press on a station picks it, a drag of the paper or the arrow keys turn the clock, and [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the values the drawing reads.

<!-- tidemark-tides-checked -->

The fit beside NOAA's constants at each station, each amplitude in centimeters and its difference in millimeters, and each phase lag and its difference in degrees.

| **Station** | **Constituent** | **Amplitude** | **NOAA** | **Difference** | **Phase** | **NOAA** | **Difference** |
|---|---|---|---|---|---|---|---|
| Bar Harbor | K1 | 14.3 | 14.1 | 1.8 | 194.3 | 193.8 | 0.53 |
| Bar Harbor | M2 | 157.7 | 157.2 | 5.4 | 92.0 | 91.9 | 0.10 |
| Bar Harbor | N2 | 34.4 | 34.6 | −1.6 | 61.6 | 61.4 | 0.18 |
| Bar Harbor | O1 | 11.1 | 11.0 | 1.1 | 174.3 | 174.4 | −0.11 |
| Bar Harbor | S2 | 23.6 | 23.8 | −2.3 | 128.0 | 128.1 | −0.08 |
| Cutler Farris Wharf | K1 | 14.5 | 14.4 | 1.1 | 192.9 | 192.8 | 0.05 |
| Cutler Farris Wharf | M2 | 203.5 | 203.3 | 1.9 | 94.2 | 94.0 | 0.22 |
| Cutler Farris Wharf | N2 | 43.2 | 43.4 | −2.0 | 64.3 | 64.1 | 0.16 |
| Cutler Farris Wharf | O1 | 11.2 | 11.2 | 0.1 | 174.2 | 175.0 | −0.84 |
| Cutler Farris Wharf | S2 | 30.5 | 31.1 | −5.5 | 132.1 | 131.9 | 0.17 |
| Eastport | K1 | 15.5 | 15.5 | 0.4 | 195.9 | 195.5 | 0.42 |
| Eastport | M2 | 265.3 | 264.8 | 4.9 | 98.5 | 98.4 | 0.13 |
| Eastport | N2 | 54.4 | 54.2 | 1.9 | 67.3 | 67.0 | 0.32 |
| Eastport | O1 | 11.8 | 11.8 | 0.5 | 176.1 | 176.3 | −0.22 |
| Eastport | S2 | 40.9 | 41.5 | −6.5 | 138.8 | 138.8 | 0.05 |
| Portland | K1 | 14.4 | 14.4 | 0.1 | 202.5 | 201.4 | 1.14 |
| Portland | M2 | 137.9 | 137.5 | 3.8 | 102.2 | 102.2 | 0.02 |
| Portland | N2 | 30.1 | 30.0 | 1.4 | 70.7 | 70.5 | 0.21 |
| Portland | O1 | 11.4 | 11.3 | 1.0 | 182.2 | 182.0 | 0.15 |
| Portland | S2 | 20.5 | 20.8 | −2.8 | 138.9 | 139.1 | −0.16 |
| Seavey Island | K1 | 13.4 | 13.4 | 0.4 | 207.3 | 207.6 | −0.34 |
| Seavey Island | M2 | 121.7 | 121.4 | 2.9 | 111.3 | 111.2 | 0.14 |
| Seavey Island | N2 | 26.3 | 26.4 | −0.6 | 80.0 | 79.8 | 0.21 |
| Seavey Island | O1 | 10.7 | 10.7 | 0.5 | 189.1 | 189.7 | −0.63 |
| Seavey Island | S2 | 17.6 | 17.8 | −2.1 | 147.9 | 147.8 | 0.06 |
| Wells | K1 | 14.0 | 14.0 | 0.4 | 202.0 | 202.1 | −0.05 |
| Wells | M2 | 131.8 | 131.7 | 0.6 | 104.7 | 104.6 | 0.11 |
| Wells | N2 | 29.9 | 29.7 | 1.5 | 72.8 | 72.4 | 0.36 |
| Wells | O1 | 11.4 | 11.2 | 1.7 | 184.5 | 185.3 | −0.77 |
| Wells | S2 | 19.5 | 19.8 | −3.4 | 140.5 | 141.0 | −0.51 |

<!-- /tidemark-tides-checked -->

## Short Records

A low-cost gauge's record runs from weeks to a few years, whereas NOAA's analysis spans five or more years. We cut each NOAA station's readings into stretches as long as the record each low-cost gauge's own fit reads, the days its readings cover between its first pass and its last, fit each stretch, and measured how far each constituent sits from NOAA's by the **root-mean-square** (*RMS*) departure, pooled across the NOAA stations, which squares each fit's departure, averages the squares, and takes the square root, giving a typical size of departure that ignores its sign and counts a large departure more than several small ones. Waves whose periods sit close together, such as M2 and N2, separate only over a record long enough for one to drift a full cycle against the other, which takes about 28 days for those two. A record as long as several stretches fits several times at each station, whereas a record longer than half NOAA's span fits once, so its row measures one fit at each station. The first table gives the departure in amplitude in millimeters, and the second the departure in phase lag in degrees. The drawing sets each gauge's record as a quarter target with NOAA's constants at its corner and a dot for each wave, its departure in amplitude up and its departure in phase lag across, as the minutes the wave takes to turn through that many degrees. A press on a gauge draws its target large, and `mise run data:compare` regenerates the values the drawing reads.

<!-- tidemark-tides-short -->

How far a fit over each gauge's record length departs from NOAA's amplitude, the RMS departure in millimeters.

| **Gauge** | **Days** | **Stretches** | **K1** | **M2** | **N2** | **O1** | **S2** |
|---|---|---|---|---|---|---|---|
| Lindsey Brook, Rockland | 58 | 31 | 30.7 | 21.4 | 54.4 | 7.9 | 49.1 |
| Rockland Public Landing, Rockland | 58 | 31 | 30.7 | 21.4 | 54.4 | 7.9 | 49.1 |
| Fort Popham, Phippsburg | 246 | 7 | 4.1 | 12.1 | 11.3 | 2.9 | 12.2 |
| Apprenticeshop, Rockland | 280 | 6 | 3.6 | 12.4 | 11.0 | 2.6 | 8.3 |
| Damariscotta River, East Boothbay | 384 | 4 | 2.7 | 10.7 | 10.6 | 2.0 | 2.8 |
| Kennebunkport | 494 | 3 | 2.4 | 10.8 | 10.2 | 2.1 | 3.2 |
| Jordan's Pier, Milbridge | 531 | 3 | 2.7 | 9.3 | 10.5 | 2.1 | 2.6 |
| Stonington Harbor | 531 | 3 | 2.7 | 9.3 | 10.5 | 2.1 | 2.6 |
| Town Pier, Jonesport | 581 | 3 | 2.3 | 8.7 | 10.6 | 1.8 | 2.6 |
| Port Clyde, St. George | 1,101 | 1 | 1.3 | 3.3 | 7.6 | 1.1 | 1.7 |
| Machias, radar | 1,111 | 1 | 1.2 | 3.3 | 7.6 | 1.1 | 1.6 |
| Machias, ultrasonic | 1,111 | 1 | 1.2 | 3.3 | 7.6 | 1.1 | 1.6 |
| Fore River, Portland | 1,126 | 1 | 1.0 | 3.2 | 7.5 | 1.0 | 1.6 |
| Cape Neddick River at Shore Road, York | 1,149 | 1 | 0.9 | 3.4 | 7.2 | 1.1 | 1.5 |
| Chebeague Island | 1,153 | 1 | 0.8 | 3.4 | 7.2 | 1.0 | 1.4 |
| Department of Marine Resources, Boothbay Harbor | 1,199 | 1 | 1.1 | 3.1 | 6.7 | 0.8 | 1.3 |
| Maine Maritime Museum, Bath | 1,199 | 1 | 1.1 | 3.1 | 6.7 | 0.8 | 1.3 |

How far a fit over each gauge's record length departs from NOAA's phase lag, the RMS departure in degrees.

| **Gauge** | **Days** | **Stretches** | **K1** | **M2** | **N2** | **O1** | **S2** |
|---|---|---|---|---|---|---|---|
| Lindsey Brook, Rockland | 58 | 31 | 13.2 | 0.9 | 8.6 | 3.7 | 10.2 |
| Rockland Public Landing, Rockland | 58 | 31 | 13.2 | 0.9 | 8.6 | 3.7 | 10.2 |
| Fort Popham, Phippsburg | 246 | 7 | 1.7 | 0.4 | 1.3 | 1.7 | 1.1 |
| Apprenticeshop, Rockland | 280 | 6 | 1.4 | 0.3 | 1.3 | 1.6 | 1.1 |
| Damariscotta River, East Boothbay | 384 | 4 | 1.1 | 0.2 | 1.1 | 1.0 | 0.5 |
| Kennebunkport | 494 | 3 | 1.1 | 0.2 | 1.1 | 1.0 | 0.5 |
| Jordan's Pier, Milbridge | 531 | 3 | 1.1 | 0.2 | 1.2 | 1.0 | 0.5 |
| Stonington Harbor | 531 | 3 | 1.1 | 0.2 | 1.2 | 1.0 | 0.5 |
| Town Pier, Jonesport | 581 | 3 | 1.0 | 0.1 | 1.0 | 1.1 | 0.6 |
| Port Clyde, St. George | 1,101 | 1 | 0.7 | 0.1 | 0.8 | 0.8 | 0.3 |
| Machias, radar | 1,111 | 1 | 0.7 | 0.1 | 0.8 | 0.8 | 0.4 |
| Machias, ultrasonic | 1,111 | 1 | 0.7 | 0.1 | 0.8 | 0.8 | 0.4 |
| Fore River, Portland | 1,126 | 1 | 0.7 | 0.1 | 0.8 | 0.9 | 0.3 |
| Cape Neddick River at Shore Road, York | 1,149 | 1 | 0.6 | 0.1 | 0.8 | 0.9 | 0.3 |
| Chebeague Island | 1,153 | 1 | 0.6 | 0.1 | 0.7 | 0.8 | 0.3 |
| Department of Marine Resources, Boothbay Harbor | 1,199 | 1 | 0.6 | 0.1 | 0.7 | 0.8 | 0.3 |
| Maine Maritime Museum, Bath | 1,199 | 1 | 0.6 | 0.1 | 0.7 | 0.8 | 0.3 |

<!-- /tidemark-tides-short -->

## Reading Across a Gap

The comparison pairs a pass with the gauge's level interpolated along a straight line between the readings on either side, which [Pairing a Pass](../methods/residuals.md#pairing-a-pass) sets out, and that line misses more of the tide's rise and fall the longer the gap runs. We hid stretches of readings at the anchors and read one hidden reading, drawn at random within each stretch, from the readings left on either side, once through the tide and once along the straight line, and measured the root-mean-square miss of each in centimeters. The tide's miss across each length is the error a tide reading across a gap that long takes.

<!-- tidemark-tides-missed -->

| **Gap** | **Stretches** | **Tide Reading** | **Straight Line** |
|---|---|---|---|
| 30 min | 3,000 | 1.2 | 1.7 |
| 1 h | 2,994 | 1.3 | 4.1 |
| 2 h | 2,994 | 1.9 | 13.3 |
| 3 h | 2,999 | 2.2 | 26.9 |
| 6 h | 2,995 | 3.5 | 87.4 |
| 12 h | 2,997 | 6.5 | 180.9 |
| 1 d | 2,997 | 7.2 | 179.1 |
| 2 d | 2,997 | 9.4 | 179.0 |
| 4 d | 3,000 | 11.4 | 164.7 |
| 7 d | 2,999 | 13.0 | 145.6 |
| 14 d | 3,000 | 13.1 | 175.7 |

<!-- /tidemark-tides-missed -->

The figure below sets the two misses against the length of the gap, both on logarithmic scales, and `mise run data:compare` regenerates the table it draws.

## Passes the Window Leaves

A pass whose readings on either side sit further apart than the window pairs with no level, and the tide reads the gauge at such a pass beside the error measured across a gap that long. The comparison's residuals read the straight line alone, so these readings stand beside them in the traces and the outages tables rather than in the residuals, and the comparison's statistics never read the pass's height less the tide's reading the outages table sets beside each.

<!-- tidemark-tides-unpaired -->

The window between two readings leaves 90 passes unpaired, and the tide reads the gauge at 88 of them. Of those, 23 span a gap no longer than about 14 days and take the error the anchors measure across a gap that long, with a median error of 6.8 cm, whereas each of the rest spans a longer gap and takes no error.

<!-- /tidemark-tides-unpaired -->

## Against the FES Tide

The height a pass gives keeps the ocean tide, so setting it against the gauge needs no tide model, whereas moving a pixel's height onto the gauge would read the tide from the FES2022 model the SWOT product carries. The global models missed the tide in Bass Strait by a standard deviation of 59 to 76 mm, more toward the coast[^hay2025], and FES2022 lagged the observed high water in the Severn[^lichtman2025]. We set the tide fitted from each gauge's own record, at the instant of each pass the gauge pairs with, against the FES ocean tide without its load tide, the median over the samples the pass keeps. The mean difference, in centimeters, holds the gauge's mean level above NAVD 88, which the fit keeps and the FES tide leaves out, so the standard deviation of the difference, in millimeters, measures how far the two depart over the passes paired with the gauge, screened and unscreened alike, and a sample over the product's land cells holds no ocean tide and takes no part.

<!-- tidemark-tides-modeled -->

| **Gauge** | **Passes** | **Mean** | **Standard Deviation** |
|---|---|---|---|
| Apprenticeshop, Rockland | 54 | 3.0 | 68.6 |
| Bar Harbor | 167 | 4.5 | 60.7 |
| Cape Neddick River at Shore Road, York | 145 | −0.7 | 61.2 |
| Chebeague Island | 109 | 6.3 | 68.1 |
| Cutler Farris Wharf | 137 | 3.8 | 109.8 |
| Damariscotta River, East Boothbay | 37 | −4.4 | 75.5 |
| Department of Marine Resources, Boothbay Harbor | 111 | 4.3 | 53.4 |
| Eastport | 115 | 7.3 | 117.7 |
| Fore River, Portland | 145 | 10.8 | 210.8 |
| Fort Popham, Phippsburg | 24 | 8.1 | 95.7 |
| Jordan's Pier, Milbridge | 88 | 77.4 | 71.1 |
| Kennebunkport | 71 | 5.1 | 56.7 |
| Lindsey Brook, Rockland | 11 | 296.0 | 811.4 |
| Machias, radar | 84 | 7.0 | 139.7 |
| Machias, ultrasonic | 90 | 5.3 | 138.8 |
| Maine Maritime Museum, Bath | 72 | 16.7 | 495.4 |
| Port Clyde, St. George | 191 | 4.1 | 55.9 |
| Portland | 165 | 2.0 | 58.0 |
| Rockland Public Landing, Rockland | 12 | 9.2 | 41.5 |
| Saco River at Camp Ellis near Saco | 166 | 1.4 | 62.1 |
| Seavey Island | 113 | 3.4 | 132.0 |
| Stonington Harbor | 49 | 84.6 | 66.2 |
| Town Pier, Jonesport | 79 | 51.9 | 87.3 |

<!-- /tidemark-tides-modeled -->

The standard deviation stays near the Bass Strait range at most gauges on open water, and reaches several decimeters where the gauge's tide departs from the tide at the samples a few kilometers away, at the gauges up the Kennebec and Machias rivers, and at Lindsey Brook, whose fit reads almost no tide. Fore River reaches 210.8 mm a few kilometers from Portland's 58.0 mm, a difference neither the river nor the fit yet accounts for.

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
