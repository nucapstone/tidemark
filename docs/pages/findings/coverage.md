# Passes Over the Network

A gauge is compared against the Surface Water and Ocean Topography (SWOT) satellite on each pass whose heights within 5 km of the gauge pair with its level, and [The Pass Schedule](../methods/schedule.md) sets out the passes whose swath covers each gauge and the looks due there. The lists below hold the pass numbers the shipped comparison pairs at each gauge and the looks of the shipped schedule, which [`mise run docs:render`](../reproduce/tasks.md#docs) writes here and [`mise run data:compare`](../reproduce/tasks.md#data) and [`mise run data:schedule`](../reproduce/tasks.md#data) compute again from the passes and the series a fresh clone fetches.

## Pass Numbers per Gauge

We counted the pass numbers the comparison pairs at each gauge, each place on a line of its own, so two sensors at one place share a line, and [One Pass Number Alone](../methods/schedule.md#one-pass-number-alone) sets out why a gauge seen on one pass number alone is flagged. A pass pairs at a gauge wherever enough of its heights lie within 5 km of the gauge, which holds at some gauges in the gap beneath the satellite as well. The figure below rings the gauge the filter at the foot of the window picks, and a press on a dot picks its gauge there and on every other Findings page.

<!-- tidemark-paired-single -->

The comparison pairs each gauge it holds on two or more pass numbers, so no gauge rests on one pass number alone.

<!-- /tidemark-paired-single -->

<!-- tidemark-paired-most -->

Each gauge below pairs on 4 pass numbers, the most of any:

- Apprenticeshop, Rockland, ME
- Jordan's Pier, Milbridge, ME
- Lindsey Brook, Rockland, Maine
- Port Clyde, St. George, ME
- Rockland Public Landing, Rockland, ME

<!-- /tidemark-paired-most -->

## Looks Held

[Looks Held and Missing](../methods/schedule.md#looks-held-and-missing) sets out which looks are due at a gauge and how the schedule dates each one the fetched passes lack.

<!-- tidemark-schedule-held -->

Of the 3,309 looks due at the gauges, which count two sensors at one place apart, the fetched passes hold 3,173.

<!-- /tidemark-schedule-held -->

## The Fate of Each Look

We followed each look due at a gauge to what became of it, kept or set aside by the screen[^lichtman2025] where a pass pairs on it, or lost at the gauge or at SWOT. Press a fate's block to list the gauges its looks come from.

## The Kennebec Gap

No swath covers the gauges below and no pass pairs at them, all of them on the Kennebec, listed from its mouth up the river:

<!-- tidemark-paired-gapped -->

- Back River Bridge, Arrowsic, ME
- Bowdoinham, ME
- Kennebec River at Gardiner, ME, an anchor
- Kennebec River at Hallowell, ME, an anchor
- Kennebec River at Calumet Bridge at Augusta, ME, an anchor

<!-- /tidemark-paired-gapped -->

The nadir tracks of passes 313 and 548 both run within 10 km of every gauge on the Kennebec, so each falls in [the gap beneath the satellite](../methods/schedule.md#distance-across-the-swath) on both passes, while every other pass leaves them more than 80 km away.

<!-- tidemark-paired-reached -->

Heights within 5 km of each gauge below still pair with its level, though no swath covers it:

- Fort Popham, Phippsburg, ME, on passes 313 and 548, 26 passes the screen keeps
- Maine Maritime Museum, Bath, Maine, on passes 313 and 548, 83 passes the screen keeps

<!-- /tidemark-paired-reached -->

Each gauge whose passes pair there stands in the tables of [Statistics and Biases](statistics.md).

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
