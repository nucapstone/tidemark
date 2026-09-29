<div align="center">
<img src="../assets/title.svg" alt="tidemark" width="640">
</div>

# Tidemark

*Satellite altimetry against Maine's tide gauges.*

Installing a new tide gauge on the Maine coast waits on a survey. The gauge itself is a downward-looking sensor that measures the distance to the water, and converting that distance into a water surface elevation needs the exact elevation of the sensor, which a crew establishes on site with high-precision equipment. The network of low-cost gauges feeding Maine's coastal flood forecasts therefore grows only as fast as those visits are scheduled.

The [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) satellite measures sea level near the coast from orbit. It measures a given stretch of shore only when it passes overhead, so it cannot replace a gauge for forecasting, but every pass over an existing gauge is a second reading of the same water surface. ***Tidemark*** compares those readings across Maine's gauge network to find out whether enough passes can establish a sensor's elevation as well as a survey does.

## Reading Order

Each section answers one kind of question and opens on the page named with it.

## The Data

[Inside the Station Catalog](sources/stations.md) names the service behind each of its columns, and [Gauges and Gaps](sources/coverage.md) sets out which gauges reach it and what the table still leaves empty.


## Reproducing the Work

Every operation runs from the command line, where [The Command Line](reference/commands.md) names each `tidemark` subcommand and what its parameters accept, and [The Task Reference](reference/tasks.md) names each `mise` task the development loop runs.

## The Team

Advised by Professor Bogden at Northeastern University's [Roux Institute](https://roux.northeastern.edu/). The [Gulf of Maine Research Institute](https://gmri.org/) runs the low-cost gauge network with NERACOOS, and its Coastal Dynamics Lab holds the surveyed sensor elevations and shares them as the project's stakeholder.
