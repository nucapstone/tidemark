# Exploratory Data Analysis

This document sets out what a first look at the data shows, beside the goal [`proposal.md`](proposal.md) states and the risks [`plan.md`](plan.md) plans around. Each section links the site page that presents its finding in full.

## Coverage

![Every catalog gauge on the Maine coast beneath the half swaths of the SWOT passes that cover a gauge, each beside its passes per cycle](../pages/figures/network_map.png)

The map draws every gauge the station catalog carries beneath the half swaths of the passes that cover it, each beside its passes per cycle. SWOT's 21-day orbit flies the same tracks every cycle, so the pass numbers covering a gauge fix how often it can be compared, and we found every gauge outside the Kennebec covered from 0.9 to 3.8 times a cycle:

| **Pass Numbers** | **Passes per Cycle** | **Gauges** |
|---|---|---|
| Four | 3.80 | *Port Clyde and the Apprenticeshop in Rockland* |
| Three | 2.80 to 2.89 | *Bar Harbor, Jordan's Pier in Milbridge, Portland, GMRI Pier, Fore River, Scarborough River, and Wells* |
| Two | 1.86 to 1.93 | *Eastport, Jonesport, the Damariscotta River, Chebeague Island, Camp Ellis, Kennebunkport, Cape Neddick, and Seavey Island* |
| One | 0.91 to 0.96 | *Cutler Farris Wharf, both Machias sensors, Verona Bridge, Stonington Harbor, and Boothbay Harbor* |
| None | 0 | *The seven on the Kennebec, from Fort Popham at its mouth to Augusta* |

- **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** sets out the seven Kennebec gauges, which sit in the gap beneath the satellite on both passes that cross the river.
- **[One Pass Number Alone](https://tidemark.fyi/methods/schedule#one-pass-number-alone)** sets out why the gauges one pass number covers lean hardest on the anchors.
- **[Looks Held and Missing](https://tidemark.fyi/methods/schedule#looks-held-and-missing)** sets out the 2,716 of 2,834 looks due at the gauges that the fetched passes hold.

## The Gauge Records

| **Finding** | **Set Out In** |
|---|---|
| *Every gauge publishes a water surface elevation above NAVD 88 rather than its distance down to the water* | **[A Reading and Its Flags](https://tidemark.fyi/sources/series#a-reading-and-its-flags)** |
| *Every low-cost gauge but Scarborough publishes QARTOD quality flags, whereas the USGS gauges publish none* | **[A Reading and Its Flags](https://tidemark.fyi/sources/series#a-reading-and-its-flags)** |
| *The USGS gauges read every six minutes, the Greenstream gauges every six or fifteen, and a Hohonu gauge anywhere from every half minute to every twelve minutes, a step that can change partway through its series* | **[A Reading and Its Flags](https://tidemark.fyi/sources/series#a-reading-and-its-flags)** |
| *Each Hohonu gauge's flood thresholds, given both above NAVD 88 and as a distance to the water, add up in pairs to the sensor's elevation in use* | **[Reading the Sensor Type](https://tidemark.fyi/sources/coverage#reading-the-sensor-type)** |
| *The two Machias sensors' elevations in use sat 12.5 cm above and 5.2 cm below today's in October 2024, so each changed partway through its record* | [The Hohonu dashboard](https://dashboard.hohonu.io/) |
| *The Fore River sensor has no water beneath it at a spring low tide* | [Its dashboard page](https://dashboard.hohonu.io/station/hohonu-191) |

## The Anchors

The NOAA stations and the USGS gauges hold the vertical reference an agency has already established, as **[Anchors and Targets](https://tidemark.fyi/sources/coverage#anchors-and-targets)** sets out, and the passes reach them unevenly:

| **Anchor** | **Pass Numbers** | **Note** |
|---|---|---|
| Eastport | 214, 520 | |
| Cutler Farris Wharf | 520 | *One pass number alone* |
| Bar Harbor | 7, 242, 520 | *No NAVD 88 tie* |
| Portland | 270, 313, 548 | |
| Seavey Island | 35, 313 | |
| Wells | 35, 270, 313 | *Removed by NOAA on 2022-08-03, before SWOT's 21-day orbit began* |
| Camp Ellis, on the Saco | 270, 313 | *The one USGS gauge a pass covers* |
| Augusta, Gardiner, and Hallowell, on the Kennebec | None | *In the gap beneath the satellite* |

Eastport, Cutler, Portland, Seavey Island, and Camp Ellis therefore set the overall level. Within the 5 km `radius-m` sets by default, we found the product flags almost no `ssh_karin` height good at any of them, which the choice of product on [#69](https://github.com/nucapstone/tidemark/issues/69) and the pass reduction's radius sweep weigh.

## Recreating the Figure

From a clone the [README](../../.github/README.md)'s Quickstart sets up, with every check **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** names passing:

1. Redraw the map from the station catalog and the pass schedule the package ships with `mise run docs:draw`, which writes `docs/pages/figures/network_map.png`.
2. Save a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login with `mise run data:login` to rebuild the schedule from the passes themselves.
3. Fetch the passes near each gauge with `mise run data:fetch:swot`.
4. Rebuild the schedule from those passes with `mise run data:schedule`, then redraw the map with `mise run docs:draw`.
