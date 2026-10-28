# Proposal

*Tidemark* tests whether the Surface Water and Ocean Topography (*SWOT*) satellite can determine the elevation of a coastal tide gauge's sensor without a field survey. The first half of the project put SWOT's water surface height and each gauge's published water level on one datum to compare them, and the second half estimates the sensor's elevation and its distance to the water at every gauge, the turn [Changes Since the First Proposal](#changes-since-the-first-proposal) records. The [README](../../../.github/README.md) gives a short overview, and **[Background](https://tidemark.fyi/background/)** explains the problem in full. [`plan.md`](plan.md) covers how we will do the work, and [`eda.md`](eda.md) covers what a first look at the data shows.

## Project and Team

- **Project**: *Tidemark*, which takes on GMRI-1, *"Skipping the survey -- can satellite altimetry speed up tide gauge deployment?"*, described in [`project.md`](project.md)
- **Repository**: [nucapstone/tidemark](https://github.com/nucapstone/tidemark), with its site at [tidemark.fyi](https://tidemark.fyi/)
- **Team**: Kaylee Faherty, Emma Morse, and James Parkington, with bios in [`bios.md`](bios.md)
- **Advisor**: Professor Bogden, at Northeastern University's [Roux Institute](https://roux.northeastern.edu/)
- **Stakeholder**: Dr. Hannah Baranes, Coastal Scientist in the [Coastal Dynamics Lab](https://gmri.org/commitments/science/coastal-dynamics/) at the [Gulf of Maine Research Institute](https://gmri.org/), whose team installed Maine's low-cost gauge network with [NERACOOS](https://neracoos.org/) and published an account of it[^baranes2026]

## Story

The [Story](project.md#story) in `project.md` ends with the project itself:

> You would compare satellite-derived water surface elevations from SWOT to those measured by Maine's existing network of ~20 tide gauges, to test whether this approach is accurate and reliable enough to use regionally.

## Capstone Goal

Surveying a new gauge's sensor is one of the most time-consuming, expensive, and error-prone steps in installing it, as the Story notes, and until it is done, the gauge's readings cannot be turned into water levels. Our goal for the second half is to estimate the sensor's elevation *z* and its distance to the water *d* at every gauge, the two lengths each published water level is computed from, using SWOT's passes and the gauge's own record. We check each estimate against a survey the model never saw, wherever the lab shares one, within the **five centimeters** the network's survey protocol is designed to hold[^baranes2026]. Beside each estimate, we report how many passes it takes and at which of Maine's gauges the satellite's coverage makes it possible, and we weigh other routes to *z* and *d*, predictive ones among them, by the same check. As a data science problem, this means estimating one unknown for each gauge, and two for each pass, from thousands of paired readings. If it works, a new gauge could join the flood forecasting network without waiting for a survey crew, and because one model covers every gauge and every pass together, the answer applies to the network as a whole rather than to a single site.

## The Measurement

| **Symbol** | **Meaning** | **Measured By** |
|---|---|---|
| *d* | The distance from the sensor down to the water | The gauge |
| *z* | The sensor's elevation above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*) | A field survey when the gauge is installed[^baranes2026] |
| *h* | The height of the water surface | SWOT, each time a pass crosses the gauge |

A low-cost gauge is a sensor mounted above the water and pointing down, so it measures *d*. The network subtracts *d* from *z* and publishes the result as the water surface elevation, as **[Distance and Survey](https://tidemark.fyi/background/network#distance-and-survey)** explains. Once a SWOT reading and a gauge reading are matched in time and place, and put on the same datum, $h + d = z$, which **[The Height From Orbit](https://tidemark.fyi/background/network#the-height-from-orbit)** illustrates.

## Data

The [Data](project.md#data) section of `project.md` names the satellite, the gauge network, and the NOAA stations. The table lists the service behind each one, along with the services that fill in what those three leave out. **[Inside the Station Catalog](https://tidemark.fyi/data/stations)** traces each gauge back to its service.

| **Source** | **Provides** | **Access** | **Details** |
|---|---|---|---|
| AVISO's [Level 3 Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003) product | *Sea surface height anomaly along every pass near each gauge, calibrated against the nadir altimeters, with the terms that rebuild the height* | Public, with a free [AVISO+](https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html) login | **[Level 3's Differences](https://tidemark.fyi/data/swot#level-3-s-differences)** |
| The [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://podaac.jpl.nasa.gov/dataset/SWOT_L2_LR_SSH_D) collection at [PO.DAAC](https://podaac.jpl.nasa.gov/) | *Sea surface height along every pass within 50 km of each gauge[^vegagimenez2025]* | Public, with a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login | **[The Satellite Passes](https://tidemark.fyi/data/swot)** |
| The [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) | *Each low-cost gauge's water surface elevation above NAVD 88, with quality flags at every gauge but Scarborough, plus a copy of each USGS gauge's record* | Public | **[The Gauge Series](https://tidemark.fyi/data/series)** |
| The stakeholder | *The surveyed sensor elevations and other records the network does not publish* | Not public | **[The Surveyed Elevation](https://tidemark.fyi/data/stations#the-surveyed-elevation)** |
| The [NOAA CO-OPS](https://tidesandcurrents.noaa.gov/) [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) and [Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) | *Each NOAA station's position, datums, and water levels* | Public | **[The NOAA Stations](https://tidemark.fyi/data/stations#the-noaa-stations)** |
| The [USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/) | *Each USGS gauge's full record, including revisions* | Public | **[Revised Readings](https://tidemark.fyi/data/series#revised-readings)** |
| The [Hohonu dashboard](https://dashboard.hohonu.io/) | *Each Hohonu gauge's sensor type and flood thresholds, each threshold given both above NAVD 88 and as a distance to the water, so each pair adds up to the sensor elevation the network uses* | Public pages, though the [API](https://hohonu.readme.io/reference/viewwaterlevel) with the distance readings needs Hohonu's permission | **[Reading the Sensor Type](https://tidemark.fyi/data/stations#reading-the-sensor-type)** |

None of these services publishes *d* or the survey of *z*, and the lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271) set out how the work proceeds without either.

- **The distance *d***: The lab judged the raw distance readings unneeded for the comparison, which reads each gauge's published level. For a Hohonu gauge, we recover *d* from the sensor elevation its dashboard thresholds give, through the routes in [`plan.md`](plan.md#routes-to-the-distance).
- **The surveyed elevation *z***: The lab reports every gauge it installed as surveyed, with each published level computed from that survey, and offers the survey records where the check in the [Approach](plan.md#the-joint-fit) needs them.

## Departures

We keep the comparison the project entry describes, with the changes below.

- **Anchors**: The NOAA stations and the USGS gauges, whose vertical reference an agency has already established, serve as anchors, as **[Anchors and Targets](https://tidemark.fyi/methods/graph#anchors-and-targets)** describes, apart from the three USGS gauges up the Kennebec, which the lab leaves out as inland. A pass that crosses an anchor shows how far off that pass is. Even NOAA stations differ from SWOT by a constant of their own, so we give each anchor an uncertainty rather than treat it as exact[^fan2026].
- **Estimating the elevation**: For each low-cost gauge, we estimate the sensor's elevation from the passes and the distance each published level implies, and only then compare it with the survey. Satellite altimetry has found jumps of about a centimeter to a decimeter in the reference levels of established gauges[^ray2023], but here there is no survey to start from.
- **The agencies' own records**: The anchors' water level series come directly from NOAA, through [#121](https://github.com/nucapstone/tidemark/issues/121), and from the USGS, through [#122](https://github.com/nucapstone/tidemark/issues/122), each reaching years further back than the ERDDAP's copies.

## Exploratory Data Analysis

A SWOT swath covers every gauge outside the Kennebec 0.9 to 3.8 times per 21-day cycle, while the seven gauges up the Kennebec, three of them USGS anchors, sit in the gap beneath the satellite. [`eda.md`](eda.md) shows the coverage gauge by gauge, what the gauge records hold, and which anchors the passes reach.

## Changes Since the First Proposal

The first proposal is `docs/classroom/proposal.md` as the [0.3.0 release](https://github.com/nucapstone/tidemark/releases/tag/0.3.0) holds it, beside its plan and EDA. Since then, the stakeholder's direction and the first half's results have changed the work in the ways below, each beside the issue or page recording it.

| **Change** | **Recorded In** |
|---|---|
| *We compare SWOT's water surface elevation with each gauge's, with the NOAA and USGS gauges as truth, the comparison the lab asked for. A published level is the sensor's elevation less its distance to the water, so SWOT's height less that level is the estimate less the survey, and the comparison needs neither the distance readings nor the survey records the first proposal asked the lab for* | The lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271), and [#164](https://github.com/nucapstone/tidemark/issues/164) |
| *NOAA's Portland station stands in for the GMRI Pier gauge, about 1.2 km away, which the lab set aside as an early test beside that station* | The lab's answers on [#74](https://github.com/nucapstone/tidemark/issues/74#issuecomment-6049878271), and [#164](https://github.com/nucapstone/tidemark/issues/164) |
| *Each pass's height comes from AVISO's Level 3 Unsmoothed product wherever enough usable samples lie near the gauge, and from PO.DAAC's Level 2 Unsmoothed file otherwise* | [#69](https://github.com/nucapstone/tidemark/issues/69), and **[Choosing a Level](https://tidemark.fyi/methods/heights#choosing-a-level)** |
| *The lab's ratings of each gauge set which enter the fit, leaving out Scarborough for its data and Back River Bridge and Bowdoinham as too far up their rivers, and the lab gave Bar Harbor's NAVD 88 tie and confirmed the Machias radar's elevation, which clears the Machias caution* | [The Gauges in the Fit](plan.md#the-gauges-in-the-fit) in `plan.md` |
| *The second half turns from comparing SWOT's height with the gauges' levels to estimating each sensor's elevation and its distance to the water at every gauge, weighing other routes to both, predictive ones among them, by the same check against a survey* | [#179](https://github.com/nucapstone/tidemark/issues/179), and the [Approach](plan.md#approach) in `plan.md` |

The [1.0.0 release](https://github.com/nucapstone/tidemark/releases/tag/1.0.0) reduces each pass to one height at each gauge with its uncertainty and moves that height onto NAVD 88, through [#120](https://github.com/nucapstone/tidemark/issues/120) and [#163](https://github.com/nucapstone/tidemark/issues/163), and **[From Samples to One Height](https://tidemark.fyi/methods/heights)** gives each step. [#164](https://github.com/nucapstone/tidemark/issues/164) opens the second half by pairing each of those heights with the gauge's level at the same instant.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>
