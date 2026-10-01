# Proposal

*Tidemark* tests whether the Surface Water and Ocean Topography (*SWOT*) satellite can set the elevation of a coastal tide gauge's sensor without a field survey, which the [README](../../.github/README.md) introduces and **[Background](https://tidemark.fyi/background/)** sets out in full. This proposal names the project and the people behind it, the story and the data it starts from, what it sets out to establish, and what a first look at the data shows, whereas [`plan.md`](plan.md) sets out how the work proceeds.

## Project and Team

*Tidemark* is project GMRI-1, *"Skipping the survey -- can satellite altimetry speed up tide gauge deployment?"*, which [`project.md`](project.md) describes.

- **Team**, *Kaylee Faherty, Emma Morse, and James Parkington, with their bios in [`bios.md`](bios.md), advised by Professor Bogden at Northeastern University's [Roux Institute](https://roux.northeastern.edu/)*
- **Stakeholder**, *Dr. Hannah Baranes, Coastal Scientist in the [Coastal Dynamics Lab](https://gmri.org/commitments/science/coastal-dynamics/) at the [Gulf of Maine Research Institute](https://gmri.org/), whose team installed Maine's low-cost gauge network with [NERACOOS](https://neracoos.org/) and published its account[^baranes2026]*

## Story

The story is the one the [Story](project.md#story) section of `project.md` copies from the published project entry, whose last bullet states the project itself:

> You would compare satellite-derived water surface elevations from SWOT to those measured by Maine's existing network of ~20 tide gauges, to test whether this approach is accurate and reliable enough to use regionally.

## The Measurement

A low-cost gauge is a sensor fixed above the water and looking down, so what it measures is the distance from the sensor down to the water, *d*. The network turns that distance into a water level by subtracting it from the elevation a survey crew established for the sensor when the gauge was installed[^baranes2026], as **[Distance and Survey](https://tidemark.fyi/background/network#distance-and-survey)** describes, and that level is what the network publishes. SWOT measures the height of the water itself, *h*, whenever one of its passes crosses the gauge, so at each pass the satellite's height and the gauge's distance add up to the sensor's elevation *z*, once the two readings are matched in time and place, as **[The Height From Orbit](https://tidemark.fyi/background/network#the-height-from-orbit)** draws it. A new gauge whose distance readings the passes can turn into an elevation could therefore join the network before a survey crew reaches it.

## Data

The [Data](project.md#data) section of `project.md` names the satellite, the gauge network, and the NOAA stations as the sources, and the table names the service that publishes each, beside the services that publish what those three leave out. **[Inside the Station Catalog](https://tidemark.fyi/sources/stations)** follows each gauge's position and metadata back to the service behind it, and the last column names the page that sets out each source.

| **Source** | **Provides** | **Access** | **Set Out In** |
|---|---|---|---|
| The [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://podaac.jpl.nasa.gov/dataset/SWOT_L2_LR_SSH_D) collection at [PO.DAAC](https://podaac.jpl.nasa.gov/) | *The height of the sea along every pass within the 50 km reach `reach-m` sets around each gauge[^vegagimenez2025]* | Public, with a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login | **[The Satellite Passes](https://tidemark.fyi/sources/swot)** |
| The [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) | *Each low-cost gauge's water level above NAVD 88, with the quality flags every one but Scarborough publishes, and a copy of each USGS gauge's* | Public | **[The Gauge Series](https://tidemark.fyi/sources/series)** |
| The stakeholder | *The surveyed sensor elevations, and the records the network does not publish* | Not public | **[The Surveyed Elevation](https://tidemark.fyi/sources/coverage#the-surveyed-elevation)** |
| The [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/) [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) and [Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) | *Each NOAA station's position, datum table, and water levels* | Public | **[The NOAA Stations](https://tidemark.fyi/sources/coverage#the-noaa-stations)** |
| The [USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/) | *Each USGS gauge's whole record, revisions included* | Public | **[Anchors and Targets](https://tidemark.fyi/sources/coverage#anchors-and-targets)** |
| The [Hohonu dashboard](https://dashboard.hohonu.io/) | *Each Hohonu gauge's sensor type and its flood thresholds, each given both above NAVD 88 and as a distance to the water, with each pair adding up to the sensor's elevation in use* | Public pages, whereas the [API](https://hohonu.readme.io/reference/viewwaterlevel) serving the distance readings needs Hohonu's permission | **[Reading the Sensor Type](https://tidemark.fyi/sources/coverage#reading-the-sensor-type)** |

The satellite's height and the water levels come straight from these services, whereas the two numbers the check turns on come from none of them as such:

- **The distance *d***, *The network publishes the water level rather than the distance, so d is the sensor's elevation in use less that level wherever that elevation held. The Hohonu dashboard gives that elevation for every Hohonu gauge, and the team asks the lab through [#74](https://github.com/nucapstone/tidemark/issues/74) for the distance readings themselves and for the Greenstream gauges, which have no such page.*
- **The surveyed elevation**, *The lab holds the survey of each gauge it installed, which no service publishes, and the team asks the lab through [#74](https://github.com/nucapstone/tidemark/issues/74) for those records, their dates, and the terms on which the project can use them.*

## Departures

The project entry compares the satellite's water surface elevations with the network's, and *Tidemark* keeps that comparison while refining it in three ways:

- **The anchors**, *The NOAA stations and the USGS gauges enter as anchors, as **[Anchors and Targets](https://tidemark.fyi/sources/coverage#anchors-and-targets)** sets out, since an agency has already established each one's vertical reference. A pass crossing one shows how far that pass's own height is off, which is how a comparison of SWOT along the US East and Gulf coasts used 12 NOAA gauges[^fan2026].*
- **The estimate itself**, *Each target, meaning a low-cost gauge whose elevation the project estimates, has its sensor elevation estimated from the satellite's height of the water and the gauge's distance down to it, then compared with its survey, which the estimate never reads. Altimetry has already found jumps of about a centimeter to a decimeter in the reference levels of established gauges[^ray2023], whereas this estimate sets a sensor's elevation with no survey to start from.*
- **The agencies' own records**, *From 0.3 on, the anchors' water levels come from NOAA and the USGS directly, whose records reach years further back than the ERDDAP's copies.*

## Capstone Goal

The goal is to establish whether enough SWOT passes, each checked against the anchors it crosses, set a low-cost gauge's sensor elevation within the **five centimeters** the network's survey protocol is designed to hold[^baranes2026], how many passes that takes, and at which of Maine's gauges the satellite's coverage allows it. A gauge whose elevation the passes can set joins the flood forecasting network without waiting on a survey crew, and the answer holds for the network as a whole rather than for one site, since one model fits every gauge and every pass together.

## Exploratory Data Analysis

![Every catalog gauge on the Maine coast beneath the half swaths of the SWOT passes that cover a gauge, each beside its passes per cycle](../pages/figures/network_map.png)

The map sets every gauge in the station catalog on the Maine coast beneath the swaths each SWOT pass measures on either side of the satellite's track, beside each gauge's passes per cycle of the satellite's 21-day orbit, and `mise run docs:draw`, which [#71](https://github.com/nucapstone/tidemark/issues/71) adds, draws it from the station catalog and the pass schedule the package ships. A swath covers every gauge outside the Kennebec from 0.9 to 3.8 times a cycle, whereas the seven gauges up the Kennebec, three of them USGS anchors, sit in the gap beneath the satellite on both passes that cross the river. Near the river's mouth, the inner edge of a swath still leaves a few heights within 5 km of Fort Popham and Back River Bridge, so the comparison has passes to work with across most of the network and almost none in that estuary. **[The Pass Schedule](https://tidemark.fyi/methods/schedule)** sets out which passes cover each gauge and when, and **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** sets up a machine to draw the map again.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>
