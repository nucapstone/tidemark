# Summary

This page answers the question [Background](../background/index.md#the-question) sets out from the network fit the package ships, each figure below read from it by [`mise run docs:render`](../reproduce/tasks.md#docs).

## At the Anchors

The anchors fix the zero point of the fit, so no median anchor offset is taken from a target's elevation.

<!-- tidemark-summary-anchors -->

The network fit holds 6 anchors and reads each from its own passes with the sensors at its place held out, which sets the elevation less the zero point at Bar Harbor −1.0 cm, Cutler Farris Wharf −0.4 cm, Eastport 0.1 cm, Portland 0.7 cm, Saco River at Camp Ellis near Saco −0.6 cm, Seavey Island −0.4 cm, 6 of 6 within 5 cm, and the zero point falls inside the interval at 6 of 6, as [Held-Out Accuracy at the Anchors](accuracy.md) tabulates.

<!-- /tidemark-summary-anchors -->

## At the Targets

The interval is the 95% interval of the elevation from drawing the passes again, as [Held-Out Accuracy at the Anchors](accuracy.md) sets out for the anchors. At a gauge whose series reports no level at which its sensor measures no distance, the elevation is the height the fit adds to the gauge's published level rather than its sensor's height above NAVD 88.

<!-- tidemark-summary-targets -->

The fit sets 16 of the 17 targets' elevations, 13 of them with the ends of the 95% interval within 5 cm of the elevation, and leaves out Lindsey Brook, Rockland, whose gauge reads the brook rather than the harbor, as [The Brook Against the Harbor](statistics.md#the-brook-against-the-harbor) sets out, so no pass over it enters the fit.

<!-- /tidemark-summary-targets -->

<details>
<summary>Every value as a table</summary>

<!-- tidemark-summary-table -->

| **Gauge** | **Elevation** | **Low** | **High** | **Within 5 cm** |
|---|---|---|---|---|
| [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 2.0 | 0.4 | 4.3 | Yes |
| [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 611.2 | 609.3 | 613.2 | Yes |
| [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 406.9 | 404.8 | 409.0 | Yes |
| [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 6.0 | 3.8 | 8.1 | Yes |
| [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | −1.4 | −3.1 | 0.4 | Yes |
| [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 412.9 | 410.7 | 415.1 | Yes |
| [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | −1.9 | −5.0 | 4.9 | No |
| [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 445.9 | 444.4 | 447.9 | Yes |
| [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 397.8 | 395.8 | 399.7 | Yes |
| [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | — | — | — | No |
| [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 529.5 | 520.0 | 535.2 | No |
| [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 521.8 | 517.7 | 524.7 | Yes |
| [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 356.1 | 346.0 | 361.7 | No |
| [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 364.3 | 362.5 | 366.1 | Yes |
| [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 2.8 | 1.3 | 5.2 | Yes |
| [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 374.6 | 373.0 | 376.6 | Yes |
| [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | −49.5 | −51.3 | −47.4 | Yes |

<!-- /tidemark-summary-table -->

</details>

## Conclusion

<!-- tidemark-summary-concluded -->

13 of the 17 targets hold both ends of the 95% interval of their elevation within 5 cm of it, the bar the survey protocol is designed to hold the total vertical uncertainty under[^baranes2026], and the other 4 do not, 1 of them with no elevation to give. Field-surveyed sensor elevations for these targets are not available to compare against, so direct accuracy against surveys rests on [Held-Out Accuracy at the Anchors](accuracy.md).

<!-- /tidemark-summary-concluded -->

## Limits

- A single gauge's offset mixes the error in its survey with SWOT's error, and no number of passes at one gauge separates the two, which only the held-out check of [Held-Out Accuracy at the Anchors](accuracy.md) does
- A target whose published level pulls its residuals far from zero, as [Statistics and Biases](statistics.md) traces, measures that level rather than SWOT
- A gauge no pass covers, as [Passes Over the Network](coverage.md) lists, has no answer
- The division of the spread among its sources is the budget [the decomposition of the disagreement](https://github.com/nucapstone/tidemark/issues/180) sets out

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
