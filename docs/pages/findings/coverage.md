# Passes Over the Network

A gauge is compared against the Surface Water and Ocean Topography (SWOT) satellite only on the passes whose swath covers it, and [The Pass Schedule](../methods/schedule.md) sets out how those passes decide how often and how well each gauge is compared. The lists below hold the gauges and passes of the schedule the package ships, which [`mise run docs:render`](../reproduce/tasks.md#docs) writes here and [`mise run data:schedule`](../reproduce/tasks.md#data) computes again from the passes a fresh clone fetches.

## Pass Numbers per Gauge

We found the gauges below that one pass number alone covers, each place on a line of its own, so two sensors at one place share a line, and [One Pass Number Alone](../methods/schedule.md#one-pass-number-alone) sets out why the schedule flags each:

<!-- tidemark-schedule-single -->

- Stonington Harbor, ME, on pass 7
- Verona Bridge, Bucksport, ME, on pass 7
- Machias, ME, on pass 285
- Department of Marine Resources, Boothbay Harbor, ME, on pass 313
- Cutler Farris Wharf, an anchor, on pass 520

<!-- /tidemark-schedule-single -->

<!-- tidemark-schedule-most -->

Every other gauge a pass covers is seen by two or more pass numbers, and each gauge below by 4, the most of any:

- Apprenticeshop, Rockland, ME
- Lindsey Brook, Rockland, Maine
- Port Clyde, St. George, ME
- Rockland Public Landing, Rockland, ME

<!-- /tidemark-schedule-most -->

## Looks Held

A look is due at a gauge in each cycle of each pass covering it, from the first crossing the fetch kept to the last, and [Looks Held and Missing](../methods/schedule.md#looks-held-and-missing) sets out how the schedule dates each look the fetched passes lack.

<!-- tidemark-schedule-held -->

Of the 3,309 looks due at the gauges, which count two sensors at one place apart, the fetched passes hold 3,173.

<!-- /tidemark-schedule-held -->

## The Kennebec Gap

No pass covers the gauges below, all of them on the Kennebec, listed from its mouth up the river:

<!-- tidemark-schedule-gapped -->

- Fort Popham, Phippsburg, ME
- Back River Bridge, Arrowsic, ME
- Maine Maritime Museum, Bath, Maine
- Bowdoinham, ME
- Kennebec River at Gardiner, ME, an anchor
- Kennebec River at Hallowell, ME, an anchor
- Kennebec River at Calumet Bridge at Augusta, ME, an anchor

<!-- /tidemark-schedule-gapped -->

The nadir tracks of passes 313 and 548 both run within 10 km of every one of them, so each gauge falls in [the gap beneath the satellite](../methods/schedule.md#distance-across-the-swath) on both passes, while every other pass leaves them more than 80 km away. The inner edge of pass 548's swath still leaves heights within 5 km of Fort Popham and a few within 5 km of Back River Bridge, whereas the gauges further up the river have none.
