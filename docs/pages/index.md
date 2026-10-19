<div align="center">
<img src="../assets/title.svg" alt="tidemark" width="640">
</div>

# Tidemark

*Satellite altimetry against Maine's tide gauges.*

Installing a new tide gauge on the Maine coast waits on a survey. The gauge itself is a downward-looking sensor that measures the distance to the water, and converting that distance into a water surface elevation needs the exact elevation of the sensor, which a crew establishes on site with high-precision equipment. The network of low-cost gauges feeding Maine's coastal flood forecasts therefore grows only as fast as those visits are scheduled.

The [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) satellite measures sea level near the coast from orbit. It measures a given stretch of shore only when it passes overhead, so it cannot replace a gauge for forecasting, but every pass over an existing gauge is a second reading of the same water surface. ***Tidemark*** compares those readings across Maine's gauge network to find out whether enough passes can establish a sensor's elevation as well as a survey does.

## The Network

Each gauge the [station catalog](data/stations.md) carries on the Maine coast takes a ring for every pass whose swath covers it, as the passes come over one at a time through the 21-day cycle. That holds for every [anchor and target](data/stations.md#anchors-and-targets), and for Wells, which NOAA has [retired](data/stations.md#the-noaa-stations). A gauge that sits in the gap of every pass takes a dashed halo instead. [`mise draw`](reproduce/tasks.md#site) redraws the map from the pass schedule, and the map under [Where a Gauge Sits](methods/schedule.md#where-a-gauge-sits) zooms in on any one gauge.

![Every gauge on the Maine coast, ringed once for each pass whose swath covers it](figures/network_cycle.svg)

## First Soundings

A crew coming into unfamiliar water takes its first soundings to find a way through, and a reader new to the project takes these sections first, which set out why a gauge waits on a survey, what data the project keeps, what it computes from them, and how to run it, each opening on the page named with it, whose own feature stands in the window beside the staff.

## The Data

The [Data](data/index.md) overview sets out each kind of data the project keeps, the side of the comparison it serves, and how a clone comes to hold it, and a page of its own follows each back to the services that publish it.

## The Team

Advised by [Professor Bogden](https://www.khoury.northeastern.edu/people/philip-bogden/) at Northeastern University's [Roux Institute](https://roux.northeastern.edu/). The [Gulf of Maine Research Institute](https://gmri.org/) runs the low-cost gauge network with NERACOOS, and its Coastal Dynamics Lab, where [Dr. Baranes](https://www.researchgate.net/profile/Hannah-Baranes) is the project's stakeholder, holds the surveyed sensor elevations and shares them.
