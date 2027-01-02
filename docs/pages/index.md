<div align="center">
<img src="../assets/nameplate.svg" alt="Tidemark. Satellite heights, checked against Maine’s tide gauges" width="900">
</div>

# Tidemark

*Satellite altimetry against Maine's tide gauges.*

Installing a new tide gauge on the Maine coast waits on a survey. The gauge itself is a downward-looking sensor that measures the distance to the water, and converting that distance into a water surface elevation needs the exact elevation of the sensor, which a crew establishes on site with high-precision equipment. The network of low-cost gauges feeding Maine's coastal flood forecasts therefore grows only as fast as those visits are scheduled.

The [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) satellite measures sea level near the coast from orbit. It measures a given stretch of shore only when it passes overhead, so it cannot replace a gauge for forecasting, but every pass over an existing gauge is a second reading of the same water surface. ***Tidemark*** compares those readings across Maine's gauge network to find out whether enough passes can establish a sensor's elevation as well as a survey does.

## The Question

[Background](background/index.md#the-question) states the bar the comparison has to clear, and [Summary](findings/summary.md) answers it from the tables the package ships and names what the answer cannot show. [The recorded talk](background/talk.md "titled"), as of `1.5.0`, sets the question and the answer out slide by slide.

## The Network

Each gauge the [station catalog](data/stations.md) carries on the Maine coast takes a ring for every pass whose swath covers it, as the passes come over one at a time through the 21-day cycle. That holds for every [anchor and target](data/stations.md#anchors-and-targets), and for Wells, which NOAA has [retired](data/stations.md#the-noaa-stations). A gauge that sits in the gap of every pass takes a dashed halo instead. Beneath them, the water and the land take close tints of one blue, stepping down with depth and up with height. [`mise draw`](reproduce/tasks.md#site) redraws the map from the pass schedule, and [the schedule's map](methods/schedule.md#the-coverage-map) zooms in on any one gauge.

![Every gauge on the Maine coast, ringed once for each pass whose swath covers it](figures/network_cycle.svg)

<!-- tidemark-caption-network_cycle -->

Data from

- [^statcan2021] Statistics Canada
- [^census2024] U.S. Census Bureau
- [^gmri2026] GMRI, NERACOOS
- [^usgs1994] USGS
- [^coops2026] NOAA CO-OPS
- [^swot2025] SWOT, PO.DAAC
- [^ryan2009] GMRT

[Credits ↓](/data/index.md#statcan2021)

<!-- /tidemark-caption-network_cycle -->

## First Soundings

A crew coming into unfamiliar water takes its first soundings to find a way through, and a reader new to the project takes these sections first. They set out why a gauge waits on a survey, what data the project keeps, what it computes from them, and how to run it, each opening on the page named with it, whose feature stands in the window beside the staff.

## The Data

At Maine State Pier in Portland, each dot pairs a SWOT height with the reading at [NOAA station 8418150](https://tidesandcurrents.noaa.gov/benchmarks/8418150.html). Select a dot to inspect the pass or a band to compare the median difference and its median absolute deviation (MAD). The [Data overview](data/index.md) traces each reading back to its source.

## The Team

The team is advised by [Professor Bogden](https://www.khoury.northeastern.edu/people/philip-bogden/) at Northeastern University's [Roux Institute](https://roux.northeastern.edu/). The Coastal Dynamics Lab at the [Gulf of Maine Research Institute](https://gmri.org/) runs the low-cost gauge network with NERACOOS and publishes the water levels its gauges record. [Dr. Baranes](https://www.researchgate.net/profile/Hannah-Baranes), a researcher in the lab, works with the team. Jordan Parkington suggested studying how sound behaves in the experiments.

[^statcan2021]: Statistics Canada 2021. "Provinces/Territories, Cartographic Boundary File, 2021 Census." <https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000b21a_e.zip>.

[^census2024]: U.S. Census Bureau 2024. "2024 Cartographic Boundary File (SHP), State and Equivalent Entities for United States, 1:500,000." <https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip>.

[^gmri2026]: Gulf of Maine Research Institute & Brown University 2026. "NERACOOS ERDDAP." *Northeastern Regional Association of Coastal Ocean Observing Systems*. <https://data.neracoos.org/erddap/>.

[^usgs1994]: United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>.

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^ryan2009]: Ryan et al. 2009. "Global Multi-Resolution Topography Synthesis." <https://doi.org/10.1029/2008GC002332>.
