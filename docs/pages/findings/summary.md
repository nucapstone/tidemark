# Summary

This page answers the question [Background](../background/index.md#the-question) sets out from the tables the package ships, each figure below read from them by [`mise run docs:render`](../reproduce/tasks.md#docs) and linked to the page that sets out the comparison it summarizes. The offsets it counts are those [The Residual and Its Parts](../methods/comparison.md#the-residual-and-its-parts) defines.

## At the Anchors

The median over the anchors is the level every target is read against.

<!-- tidemark-summary-anchors -->

SWOT reads 3.0 cm above the gauges at the median anchor offset, the median over the 5 anchors whose datum the comparison trusts, leaving out Saco River at Camp Ellis near Saco, whose datum is uncertain. Of the 5 anchors, 5 sit within 5 cm of the median anchor offset, 5 of them with a median absolute deviation within 5 cm too, each offset drawn on [Offsets and Spreads](offsets.md#every-gauge-s-offset) against zero rather than against the median anchor offset.

<!-- /tidemark-summary-anchors -->

## At the Targets

The median absolute deviation (*MAD*) is how widely a target's residuals spread about its offset, each set out for every gauge on [Statistics and Biases](statistics.md#the-statistics-at-each-gauge), the offset there under **Median** before the median anchor offset is taken from it.

<!-- tidemark-summary-targets -->

Of the 17 targets, 10 sit within 5 cm of the median anchor offset, 8 of them with a median absolute deviation within 5 cm too.

<!-- /tidemark-summary-targets -->

<details>
<summary>Every value as a table</summary>

<!-- tidemark-summary-table -->

| **Gauge** | **Offset Less Median** | **MAD** | **Offset Within 5 cm** | **MAD Within 5 cm** |
|---|---|---|---|---|
| [Apprenticeshop, Rockland](offsets.md?gauge=Greenstream_tide_ME_RKL) | 4.3 | 3.9 | Yes | Yes |
| [Cape Neddick River at Shore Road, York](offsets.md?gauge=Hohonu_tide_Cape_Neddick_River_York_ME) | 2.9 | 3.1 | Yes | Yes |
| [Chebeague Island](offsets.md?gauge=Hohonu_tide_Chebague_Island_ME) | 0.5 | 4.3 | Yes | Yes |
| [Damariscotta River, East Boothbay](offsets.md?gauge=Hohonu_tide_East_Boothbay_ME) | 10.4 | 3.6 | No | Yes |
| [Department of Marine Resources, Boothbay Harbor](offsets.md?gauge=Hohonu_tide_Boothbay_Harbor_ME) | 1.3 | 3.0 | Yes | Yes |
| [Fore River, Portland](offsets.md?gauge=Hohonu_tide_Fore_River_Portland_ME) | −5.3 | 6.7 | No | No |
| [Fort Popham, Phippsburg](offsets.md?gauge=Greenstream_tide_ME_FPP) | −0.8 | 4.4 | Yes | Yes |
| [Jordan's Pier, Milbridge](offsets.md?gauge=Hohonu_tide_Jordans_Pier_ME) | −71.3 | 3.7 | No | Yes |
| [Kennebunkport](offsets.md?gauge=Hohonu_tide_Kennebunkport_ME_KBT) | −2.1 | 3.2 | Yes | Yes |
| [Lindsey Brook, Rockland](offsets.md?gauge=brown_tide_ME_RLB) | −254.7 | 77.1 | No | No |
| [Machias, radar](offsets.md?gauge=Hohonu_tide_Machias_radar) | 5.6 | 9.3 | No | No |
| [Machias, ultrasonic](offsets.md?gauge=Hohonu_tide_Machias_ultrasonic) | 3.9 | 6.7 | Yes | No |
| [Maine Maritime Museum, Bath](offsets.md?gauge=Hohonu_tide_Bath_ME) | 4.1 | 14.8 | Yes | No |
| [Port Clyde, St. George](offsets.md?gauge=Hohonu_tide_Port_Clyde_ME) | 0.5 | 3.4 | Yes | Yes |
| [Rockland Public Landing, Rockland](offsets.md?gauge=brown_tide_ME_RPL) | 4.5 | 2.3 | Yes | Yes |
| [Stonington Harbor](offsets.md?gauge=Hohonu_tide_Stonington_Harbor_ME) | −78.8 | 3.6 | No | Yes |
| [Town Pier, Jonesport](offsets.md?gauge=Hohonu_tide_ME_JON) | −47.3 | 4.7 | No | Yes |

<!-- /tidemark-summary-table -->

</details>

## Conclusion

<!-- tidemark-summary-concluded -->

8 of the 17 targets hold both their offset less the median anchor offset and their median absolute deviation within 5 cm, the bar the survey protocol is designed to hold the total vertical uncertainty under[^baranes2026], and the other 9 fall outside it on one or both.

<!-- /tidemark-summary-concluded -->

## Limits

- A single gauge's offset mixes the error in its survey with SWOT's error, and no number of passes at one gauge separates the two, which only the held-out check of [the accuracy measurement](https://github.com/nucapstone/tidemark/issues/179) does
- A target whose published level pulls its residuals far from zero, as [Statistics and Biases](statistics.md) traces, measures that level rather than SWOT
- A gauge no pass covers, as [Passes Over the Network](coverage.md) lists, has no answer
- The division of the spread among its sources is the budget [the decomposition of the disagreement](https://github.com/nucapstone/tidemark/issues/180) sets out

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
