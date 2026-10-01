# Proposal

*Tidemark* tests whether the Surface Water and Ocean Topography (*SWOT*) satellite can set the elevation of a coastal tide gauge's sensor without a field survey. This proposal names the project, its story, its data, and its goal, and sets out the first look at the data, whereas [`plan.md`](plan.md) sets out how the work proceeds.

## Project and Team

*Tidemark* is project GMRI-1, *"Skipping the survey -- can satellite altimetry speed up tide gauge deployment?"*, which [`project.md`](project.md) describes.

- **Team**: *Kaylee Faherty, Emma Morse, and James Parkington, with their bios in [`bios.md`](bios.md), advised by Professor Bogden at Northeastern University's [Roux Institute](https://roux.northeastern.edu/)*
- **Stakeholder**: *Dr. Hannah Baranes, Coastal Scientist in the Coastal Dynamics Lab at the [Gulf of Maine Research Institute](https://gmri.org/), whose team installed Maine's low-cost gauge network with [NERACOOS](https://neracoos.org/) and published its account[^baranes2026]*

## Story

The story is the one the [Story](project.md#story) section of `project.md` copies from the published project entry, whose last bullet states the project itself:

> You would compare satellite-derived water surface elevations from SWOT to those measured by Maine's existing network of ~20 tide gauges, to test whether this approach is accurate and reliable enough to use regionally.

## Data

The [Data](project.md#data) section of `project.md` names the satellite, the gauge network, and the NOAA stations as the sources, and the table names the service that publishes each, beside the services that publish what those three leave out.

| **Source** | **Provides** | **Access** |
|---|---|---|
| The [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://podaac.jpl.nasa.gov/dataset/SWOT_L2_LR_SSH_D) collection at [PO.DAAC](https://podaac.jpl.nasa.gov/) | *The height of the sea along every pass within the 50 km reach `reach-m` sets around each gauge* | Public, with a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login |
| The [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) | *Each low-cost gauge's water level above NAVD 88, with the quality flags every one but Scarborough publishes, and a copy of each USGS gauge's* | Public |
| The stakeholder | *The surveyed sensor elevations, and the records the network does not publish* | Not public |
| The [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/) [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) and [Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) | *Each NOAA station's position, datum table, and water levels* | Public |
| The [USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/) | *Each USGS gauge's whole record, revisions included* | Public |
| The [Hohonu dashboard](https://dashboard.hohonu.io/) | *Each Hohonu gauge's sensor type and its flood thresholds, given both above NAVD 88 and as a distance to the water, whose sum is the sensor's height in use* | Public pages, whereas the [API](https://hohonu.readme.io/reference/viewwaterlevel) serving the distance readings needs Hohonu's permission |

## Departures

The project entry compares the satellite's water surface elevations with the network's, and *Tidemark* keeps that comparison while refining it in three ways:

- **Anchors**: *The NOAA stations and the USGS gauges enter as anchors, as **[Anchors and Targets](https://tidemark.fyi/sources/coverage#anchors-and-targets)** sets out, since an agency has already established each one's vertical reference, so a pass crossing one shows how far that pass's own height is off.*
- **The estimate itself**: *Each target, meaning a low-cost gauge whose elevation the project estimates, has its sensor elevation estimated from the satellite's height of the water and the gauge's distance down to it, then tested against its survey held out, because a published water level already carries the elevation it was computed from.*
- **The agencies' own records**: *From 0.3 on, the anchors' water levels come from NOAA and the USGS directly, whose records reach years further back than the ERDDAP's copies.*

## Capstone Goal

The goal is to establish whether enough SWOT passes, each checked against the anchors it crosses, fix a low-cost gauge's sensor elevation within the **five centimeters** the network's survey protocol is designed to hold[^baranes2026], how many passes that takes, and at which of Maine's gauges the satellite's coverage allows it. The contribution builds on the story in that a gauge whose elevation the passes can set joins the flood forecasting network without waiting on a survey crew, and the answer holds for the network as a whole rather than for one site, since one model fits every gauge and every pass together.

## Exploratory Data Analysis

![Every catalog gauge on the Maine coast beneath the half swaths of the SWOT passes that cover a gauge, each beside its passes per cycle](../pages/figures/network_map.png)

The map sets every gauge in the station catalog on the Maine coast beneath the half swaths of the SWOT passes that cover it, beside each gauge's passes per cycle of the satellite's 21-day orbit, and `mise run docs:draw` draws it from the station catalog and the pass schedule the package ships. A swath covers every gauge outside the Kennebec from 0.9 to 3.8 times a cycle, whereas the seven gauges up the Kennebec, three of them USGS anchors, sit in the gap beneath the satellite on both passes that cross the river. Only the inner edge of pass 548 leaves heights near Fort Popham and Back River Bridge, so the comparison has passes to work with across most of the network and almost none in that estuary. **[The Pass Schedule](https://tidemark.fyi/methods/schedule)** sets out which passes cover each gauge and when.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
