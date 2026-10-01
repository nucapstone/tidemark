# Proposal

*Tidemark* tests whether the Surface Water and Ocean Topography (*SWOT*) satellite can determine the elevation of a coastal tide gauge's sensor without a field survey. The [README](../../.github/README.md) gives a short overview, and **[Background](https://tidemark.fyi/background/)** explains the problem in full. [`plan.md`](plan.md) covers how we will do the work, and [`eda.md`](eda.md) covers what a first look at the data shows.

## Project and Team

- **Project**: *Tidemark*, which takes on GMRI-1, *"Skipping the survey -- can satellite altimetry speed up tide gauge deployment?"*, described in [`project.md`](project.md)
- **Repository**: [nucapstone/tidemark](https://github.com/nucapstone/tidemark), with its site at [tidemark.fyi](https://tidemark.fyi/)
- **Team**: Kaylee Faherty, Emma Morse, and James Parkington, with bios in [`bios.md`](bios.md)
- **Advisor**: Professor Bogden, at Northeastern University's [Roux Institute](https://roux.northeastern.edu/)
- **Stakeholder**: Dr. Hannah Baranes, Coastal Scientist in the [Coastal Dynamics Lab](https://gmri.org/commitments/science/coastal-dynamics/) at the [Gulf of Maine Research Institute](https://gmri.org/), whose team installed Maine's low-cost gauge network with [NERACOOS](https://neracoos.org/) and published an account of it[^baranes2026]

## Story

The [Story](project.md#story) in `project.md` ends with the project itself:

> You would compare satellite-derived water surface elevations from SWOT to those measured by Maine's existing network of ~20 tide gauges, to test whether this approach is accurate and reliable enough to use regionally.

## The Measurement

| **Symbol** | **Meaning** | **Measured By** |
|---|---|---|
| *d* | The distance from the sensor down to the water | The gauge |
| *z* | The sensor's elevation above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*) | A field survey when the gauge is installed[^baranes2026] |
| *h* | The height of the water surface | SWOT, each time a pass crosses the gauge |

A low-cost gauge is a sensor mounted above the water and pointing down, so it measures *d*. The network subtracts *d* from *z* and publishes the result as the water surface elevation, as **[Distance and Survey](https://tidemark.fyi/background/network#distance-and-survey)** explains. Once a SWOT reading and a gauge reading are matched in time and place and put on the same datum, *h* + *d* = *z*, which **[The Height From Orbit](https://tidemark.fyi/background/network#the-height-from-orbit)** illustrates. If enough passes pin down *z*, a new gauge could join the network before a survey crew reaches it.

## Data

The [Data](project.md#data) section of `project.md` names the satellite, the gauge network, and the NOAA stations. The table lists the service behind each one, along with the services that fill in what those three leave out. **[Inside the Station Catalog](https://tidemark.fyi/sources/stations)** traces each gauge back to its service.

| **Source** | **Provides** | **Access** | **Details** |
|---|---|---|---|
| The [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://podaac.jpl.nasa.gov/dataset/SWOT_L2_LR_SSH_D) collection at [PO.DAAC](https://podaac.jpl.nasa.gov/) | *Sea surface height along every pass within 50 km of each gauge, the reach `reach-m` sets[^vegagimenez2025]* | Public, with a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login | **[The Satellite Passes](https://tidemark.fyi/sources/swot)** |
| The [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) | *Each low-cost gauge's water surface elevation above NAVD 88, with quality flags at every gauge but Scarborough, plus a copy of each USGS gauge's record* | Public | **[The Gauge Series](https://tidemark.fyi/sources/series)** |
| The stakeholder | *The surveyed sensor elevations and other records the network does not publish* | Not public | **[The Surveyed Elevation](https://tidemark.fyi/sources/coverage#the-surveyed-elevation)** |
| The [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/) [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) and [Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) | *Each NOAA station's position, datums, and water levels* | Public | **[The NOAA Stations](https://tidemark.fyi/sources/coverage#the-noaa-stations)** |
| The [USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/) | *Each USGS gauge's full record, including revisions* | Public | **[Revised Readings](https://tidemark.fyi/sources/series#revised-readings)** |
| The [Hohonu dashboard](https://dashboard.hohonu.io/) | *Each Hohonu gauge's sensor type and flood thresholds, each threshold given both above NAVD 88 and as a distance to the water, so each pair adds up to the sensor's elevation in use* | Public pages, though the [API](https://hohonu.readme.io/reference/viewwaterlevel) with the distance readings needs Hohonu's permission | **[Reading the Sensor Type](https://tidemark.fyi/sources/coverage#reading-the-sensor-type)** |

None of these services publishes the two numbers the check depends on, so we are asking the lab for both in [#74](https://github.com/nucapstone/tidemark/issues/74).

- **The distance *d***: The network publishes water levels rather than distances. For a Hohonu gauge, we can recover *d* by subtracting the published water level from the elevation in use, meaning the elevation the network's conversion reads, which the dashboard thresholds give. That only holds for the period that elevation was in use, and the Greenstream gauges have no dashboard page, so we are also asking for the raw distance readings.
- **The surveyed elevation *z***: The lab holds the survey of each gauge it installed. We are asking for those records, their dates, and permission to use them. Where the lab confirms the network's conversion reads the survey, the elevation in use is the survey.

## Departures

We keep the comparison the project entry describes, with three changes.

- **Anchors**: The NOAA stations and the USGS gauges, whose vertical reference an agency has already established, serve as anchors, as **[Anchors and Targets](https://tidemark.fyi/sources/coverage#anchors-and-targets)** describes. A pass that crosses an anchor shows how far off that pass is. Even NOAA stations differ from SWOT by a constant of their own, so we give each anchor an uncertainty rather than treat it as exact[^fan2026].
- **Estimating the elevation**: For each target, meaning a low-cost gauge whose elevation we estimate, we estimate the sensor's elevation from the passes and the distance readings alone, and only then compare it with the survey. Altimetry has found jumps of about a centimeter to a decimeter in the reference levels of established gauges[^ray2023], but here there is no survey to start from.
- **The agencies' own records**: From 0.3 on, the anchors' water level series come directly from NOAA and the USGS, which reach years further back than the ERDDAP's copies.

## Capstone Goal

Surveying a new gauge's sensor is one of the most time-consuming, expensive, and error-prone steps in installing it, as the Story notes, and until it is done the gauge's readings cannot be turned into water levels. Our goal is to find out whether enough SWOT passes, each checked against the anchors it crosses, can set that elevation instead, within the **five centimeters** the network's survey protocol is designed to hold[^baranes2026], how many passes that takes, and at which of Maine's gauges the satellite's coverage makes it possible. As a data science problem, this means estimating one unknown for each gauge and two for each pass from thousands of paired readings, then checking each estimate against a survey the model never saw. If it works, a new gauge could join the flood forecasting network without waiting for a survey crew. Because one model covers every gauge and every pass together, the answer applies to the network as a whole rather than to a single site.

## Exploratory Data Analysis

A SWOT swath covers every gauge outside the Kennebec 0.9 to 3.8 times per 21-day cycle, while the seven gauges up the Kennebec, three of them USGS anchors, sit in the gap beneath the satellite. [`eda.md`](eda.md) shows the coverage gauge by gauge, what the gauge records hold, and which anchors the passes reach.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>
