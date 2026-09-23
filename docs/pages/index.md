<div align="center">
<img src="../assets/title.svg" alt="tidemark" width="640">
</div>

# Tidemark

*Satellite altimetry against Maine's tide gauges.*

Installing a new tide gauge on the Maine coast waits on a survey. The gauge itself is a downward-looking sensor that measures the distance to the water, and converting that distance into a water surface elevation needs the exact elevation of the sensor, which a crew establishes on site with high-precision equipment. The network of low-cost gauges feeding Maine's coastal flood forecasts therefore grows only as fast as those visits are scheduled.

The [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) satellite measures sea level near the coast from orbit. It sees a given stretch of shore only when it passes overhead, so it cannot replace a gauge for forecasting, but every pass over an existing gauge is a second reading of the same water surface. ***Tidemark*** compares those readings across Maine's gauge network to find out whether enough passes can establish a sensor's elevation as well as a survey does.

## Reading Order

Each section answers one kind of question, and the table names the page that opens it.

| **Section** | **What It Answers** | **Start With** |
|---|---|---|
| [Background](background/index.md) | *Why a gauge's reading is unusable until its sensor has been surveyed, and what a satellite could change* | [The Unsurveyed Gauge](background/network.md) |
| [Sources](sources/index.md) | *Which service publishes an input the comparison reads, and what that service leaves unanswered* | [Inside the Station Catalog](sources/stations.md) |
| [Related Work](related-work/index.md) | *How other teams have measured and worked around each place an error can enter the comparison* | [The Four Error Sources](related-work/errors.md) |
| [Methods](methods/index.md) | *How the project computes the comparison, and why each part of it is built the way it is* | [The Analysis Graph](methods/graph.md) |
| [Reference](reference/index.md) | *Every subcommand, every task, and what each service's response carries* | [The Command Line](reference/commands.md) |
| [Reproduce](reproduce/index.md) | *How to get from an empty directory to a machine ready to fetch the data* | [From a Fresh Clone](reproduce/clone.md) |

## The Data

| **Source** | **What It Provides** | **Access** |
|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | *Water surface heights along each pass over the Gulf of Maine* | Free Earthdata account |
| [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | *Water level records from Maine's low-cost tide gauges* | Public [ERDDAP](https://data.neracoos.org/erddap/) |
| The station catalog | *Where each gauge sits, which kind of sensor measures the water there, and which of them have a surveyed elevation* | Shipped in the package |
| NOAA [CO-OPS](https://tidesandcurrents.noaa.gov/) reference stations | *Water levels with established datums at every Maine station NOAA still operates, and at Wells, which it removed in 2022* | Public API |
| The stakeholder | *Each sensor's surveyed elevation, and any series from before a gauge joined the ERDDAP* | Shared by hand |

[Inside the Station Catalog](sources/stations.md) names the service behind each of its columns, and [Gauges and Gaps](sources/coverage.md) sets out which gauges reach it and what the table still leaves empty.

## The Analysis Graph

Each step of the analysis is a Python function whose arguments name the earlier results it needs, and [Apache Hamilton](https://hamilton.apache.org/) reads those names to work out which step has to run before which. `tidemark run` computes them together, and Hamilton keeps a copy of every result, so a rerun repeats only a step whose code or inputs changed and reuses the rest as they stand.

The steps in place today read the station catalog and separate the two kinds of gauge the comparison treats differently, which [Gauges and Gaps](sources/coverage.md) explains. Each table a step returns is checked against a schema naming the columns it carries and the values each one accepts, so a table that breaks its schema stops the run at the step that computed it rather than several steps later.

[The Analysis Graph](methods/graph.md) takes each part of this in full, covering how a step is declared, what a rerun repeats and what it computes again, and where every analytic choice is written down.

## Reproducing the Work

Every stage of the work runs from the command line. [The Command Line](reference/commands.md) names each `tidemark` subcommand, what it does, and what each of its parameters accepts, and [The Task Reference](reference/tasks.md) names each `mise` task the development loop runs. Each page is written by hand around one block the code regenerates, so the reference on it says what the installed command and the task tree say.

## The Team

*Tidemark* is the work of Kaylee Faherty, Emma Morse, and James Parkington, advised by Professor Bogden at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), with a researcher in the Coastal Dynamics Lab at the [Gulf of Maine Research Institute](https://gmri.org/) as the stakeholder.
