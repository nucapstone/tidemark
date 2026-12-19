# Summary

This page answers the question [Background](../background/index.md#the-question) sets out from the network fit the package ships, each figure below read from it by [`mise run docs:render`](../reproduce/tasks.md#docs).

## At the Anchors

The anchors fix the zero point of the fit, so no median anchor offset is taken from a target's elevation.

<!-- tidemark-summary-anchors -->

The network fit holds 6 anchors and reads each from its own passes with the sensors at its place held out, which sets the elevation less the zero point at Bar Harbor −0.3 cm, Cutler Farris Wharf −0.9 cm, Eastport −2.4 cm, Portland 2.4 cm, Saco River at Camp Ellis near Saco 0.7 cm, Seavey Island −0.2 cm, 6 of 6 within 5 cm, and the zero point falls inside the interval at 4 of 6, as [Held-Out Accuracy at the Anchors](accuracy.md) tabulates.

<!-- /tidemark-summary-anchors -->

## At the Targets

The interval is the 95% interval of the elevation from drawing the passes again, as [Held-Out Accuracy at the Anchors](accuracy.md) sets out for the anchors. At a gauge whose series reports no level at which its sensor measures no distance, the elevation is the height the fit adds to the gauge's published level rather than its sensor's height above NAVD 88.

<!-- tidemark-summary-targets -->

The fit sets 16 of the 17 targets' elevations, 14 of them with the ends of the 95% interval within 5 cm of the elevation, and leaves out Lindsey Brook, Rockland, whose gauge reads the brook rather than the harbor, as [The Brook Against the Harbor](statistics.md#the-brook-against-the-harbor) sets out, so no pass over it enters the fit.

<!-- /tidemark-summary-targets -->

<details>
<summary>Every value as a table</summary>

<!-- tidemark-summary-table -->

| **Gauge** | **Elevation** | **Low** | **High** | **Within 5 cm** |
|---|---|---|---|---|
| [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 3.2 | 1.6 | 4.5 | Yes |
| [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 612.5 | 610.7 | 614.4 | Yes |
| [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 408.7 | 406.8 | 410.3 | Yes |
| [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 7.9 | 5.9 | 9.9 | Yes |
| [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 0.1 | −1.4 | 1.6 | Yes |
| [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | 408.5 | 406.2 | 410.7 | Yes |
| [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | −1.6 | −4.9 | 2.8 | Yes |
| [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | 445.5 | 444.2 | 446.9 | Yes |
| [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | 398.8 | 397.0 | 400.7 | Yes |
| [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | — | — | — | No |
| [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 510.6 | 507.6 | 518.9 | No |
| [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 517.1 | 515.0 | 519.5 | Yes |
| [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 353.3 | 348.7 | 359.2 | No |
| [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | −0.5 | −1.9 | 0.8 | Yes |
| [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 3.3 | 1.4 | 4.9 | Yes |
| [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | 374.5 | 373.0 | 375.8 | Yes |
| [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | −49.9 | −51.6 | −48.4 | Yes |

<!-- /tidemark-summary-table -->

</details>

## Conclusion

<!-- tidemark-summary-concluded -->

14 of the 17 targets hold both ends of the 95% interval of their elevation within 5 cm of it, the bar the survey protocol is designed to hold the total vertical uncertainty under[^baranes2026], and the other 3 do not, 1 of them with no elevation to give. Field-surveyed sensor elevations for these targets are not available to compare against, so direct accuracy against surveys rests on [Held-Out Accuracy at the Anchors](accuracy.md).

<!-- /tidemark-summary-concluded -->

## Limits

- A single gauge's offset mixes the error in its survey with SWOT's error, and no number of passes at one gauge separates the two, which only the held-out check of [Held-Out Accuracy at the Anchors](accuracy.md) does
- A target whose published level pulls its residuals far from zero, as [Statistics and Biases](statistics.md) traces, measures that level rather than SWOT
- A gauge no pass covers, as [Passes Over the Network](coverage.md) lists, has no answer
- The division of the spread among its sources is the budget [the decomposition of the disagreement](https://github.com/nucapstone/tidemark/issues/180) sets out

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
