# Proposal

*Tidemark* tests whether the Surface Water and Ocean Topography (*SWOT*) satellite can set the elevation of a coastal tide gauge's sensor without a field survey, which the [README](../../.github/README.md) introduces and **[Background](https://tidemark.fyi/background/)** sets out in full. This proposal names the project, its people, its story, its data, and its goal, whereas [`plan.md`](plan.md) sets out how the work proceeds and [`eda.md`](eda.md) what a first look at the data shows.

## Project and Team

- **Project**, *GMRI-1, "Skipping the survey -- can satellite altimetry speed up tide gauge deployment?", which [`project.md`](project.md) describes*
- **Team**, *Kaylee Faherty, Emma Morse, and James Parkington, whose bios [`bios.md`](bios.md) carries*
- **Advisor**, *Professor Bogden, at Northeastern University's [Roux Institute](https://roux.northeastern.edu/)*
- **Stakeholder**, *Dr. Hannah Baranes, Coastal Scientist in the [Coastal Dynamics Lab](https://gmri.org/commitments/science/coastal-dynamics/) at the [Gulf of Maine Research Institute](https://gmri.org/), whose team installed Maine's low-cost gauge network with [NERACOOS](https://neracoos.org/) and published its account[^baranes2026]*

## Story

The [Story](project.md#story) in `project.md` closes on the project itself:

> You would compare satellite-derived water surface elevations from SWOT to those measured by Maine's existing network of ~20 tide gauges, to test whether this approach is accurate and reliable enough to use regionally.

## The Measurement

Three numbers meet at every gauge a SWOT pass crosses, as **[Distance and Survey](https://tidemark.fyi/background/network#distance-and-survey)** and **[The Height From Orbit](https://tidemark.fyi/background/network#the-height-from-orbit)** set out:

| **Symbol** | **What It Is** | **Where It Comes From** |
|---|---|---|
| *d* | *The distance from the sensor down to the water* | The gauge's own reading |
| *z* | *The sensor's elevation above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (NAVD 88)* | A survey crew's survey at installation[^baranes2026] |
| *h* | *The height of the water* | Each SWOT pass crossing the gauge |

- The network subtracts *d* from *z* and publishes the result as the water surface elevation.
- At each pass, *h* + *d* = *z*, once the two readings are matched in time and place and brought onto one vertical datum.
- A new gauge whose distance readings the passes can turn into an elevation could therefore join the network before a survey crew reaches it.

## Data

The [Data](project.md#data) in `project.md` names the satellite, the gauge network, and the NOAA stations, and the table names the service behind each, beside the services that fill what those three leave out. **[Inside the Station Catalog](https://tidemark.fyi/sources/stations)** follows each gauge back to its service.

| **Source** | **Provides** | **Access** | **Set Out In** |
|---|---|---|---|
| The [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://podaac.jpl.nasa.gov/dataset/SWOT_L2_LR_SSH_D) collection at [PO.DAAC](https://podaac.jpl.nasa.gov/) | *The height of the sea along every pass within the 50 km reach `reach-m` sets around each gauge[^vegagimenez2025]* | Public, with a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login | **[The Satellite Passes](https://tidemark.fyi/sources/swot)** |
| The [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) | *Each low-cost gauge's water surface elevation above NAVD 88, with the quality flags every one but Scarborough publishes, and a copy of each USGS gauge's* | Public | **[The Gauge Series](https://tidemark.fyi/sources/series)** |
| The stakeholder | *The surveyed sensor elevations, and the records the network does not publish* | Not public | **[The Surveyed Elevation](https://tidemark.fyi/sources/coverage#the-surveyed-elevation)** |
| The [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/) [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) and [Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) | *Each NOAA station's position, datum table, and water levels* | Public | **[The NOAA Stations](https://tidemark.fyi/sources/coverage#the-noaa-stations)** |
| The [USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/) | *Each USGS gauge's whole record, revisions included* | Public | **[Revised Readings](https://tidemark.fyi/sources/series#revised-readings)** |
| The [Hohonu dashboard](https://dashboard.hohonu.io/) | *Each Hohonu gauge's sensor type and its flood thresholds, each given both above NAVD 88 and as a distance to the water, with each pair adding up to the sensor's elevation in use* | Public pages, whereas the [API](https://hohonu.readme.io/reference/viewwaterlevel) serving the distance readings needs Hohonu's permission | **[Reading the Sensor Type](https://tidemark.fyi/sources/coverage#reading-the-sensor-type)** |

The two numbers the check turns on come from none of these services as such, and the team asks the lab for both through [#74](https://github.com/nucapstone/tidemark/issues/74):

| **Number** | **Where It Comes From** |
|---|---|
| The distance *d* | *The sensor's elevation in use, meaning the elevation the network's conversion reads, less the water surface elevation, wherever that elevation in use held. The Hohonu dashboard gives the elevation in use for every Hohonu gauge, whereas the Greenstream gauges have no such page, so the team asks the lab for theirs and for the distance readings themselves* |
| The surveyed elevation *z* | *The lab's survey of each gauge it installed, which no service publishes, with its date and the terms on which the project can use it. The elevation in use is that survey wherever the lab confirms the conversion reads it* |

## Departures

*Tidemark* keeps the project entry's comparison and refines it in three ways:

- **The anchors**, *The NOAA stations and the USGS gauges enter as anchors, since an agency has already established each one's vertical reference, as **[Anchors and Targets](https://tidemark.fyi/sources/coverage#anchors-and-targets)** sets out. A pass crossing one shows how far that pass's height is off, and each anchor enters with an uncertainty of its own, since even NOAA stations sit above or below SWOT by a constant of their own[^fan2026].*
- **The estimate itself**, *Each target, meaning a low-cost gauge whose elevation the project estimates, takes its elevation from the passes and its distance readings alone, and only then meets the survey the estimate never reads. Altimetry has found jumps of about a centimeter to a decimeter in established gauges' reference levels[^ray2023], whereas this estimate starts from no survey at all.*
- **The agencies' own records**, *From 0.3 on, the anchors' water level series come from NOAA and the USGS directly, reaching years further back than the ERDDAP's copies.*

## Capstone Goal

The goal is to establish, against the **five centimeters** the network's survey protocol is designed to hold[^baranes2026]:

- Whether enough SWOT passes, each checked against the anchors it crosses, set a low-cost gauge's sensor elevation within that bound
- How many passes that takes
- At which of Maine's gauges the satellite's coverage allows it

A gauge whose elevation the passes can set joins the flood forecasting network without waiting on a survey crew, and since one model fits every gauge and every pass together, the answer holds for the network as a whole rather than for one site.

## Exploratory Data Analysis

A swath covers every gauge outside the Kennebec from 0.9 to 3.8 times a cycle of the satellite's 21-day orbit, whereas the seven gauges up the Kennebec, three of them USGS anchors, sit in the gap beneath the satellite. [`eda.md`](eda.md) sets out that coverage gauge by gauge, what the gauge records hold, and which anchors the passes reach.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>
