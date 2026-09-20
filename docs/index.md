# Tidemark

*Satellite altimetry against Maine's tide gauges.*

Installing a new tide gauge on the Maine coast waits on a survey. The gauge itself is a downward-looking sensor that measures the distance to the water, and converting that distance into a water surface elevation needs the exact elevation of the sensor, which a crew establishes on site with high-precision equipment. That survey is what a new gauge waits on, since it needs a crew on site with high-precision equipment before the sensor's elevation is known at all, so the network of low-cost gauges feeding Maine's coastal flood forecasts grows only as fast as those visits are scheduled.

The [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) satellite measures sea level near the coast from orbit. It sees a given stretch of shore only when it passes overhead, so it cannot replace a gauge for forecasting, but every pass over an existing gauge is a second reading of the same water surface. ***Tidemark*** compares those readings across Maine's gauge network to find out whether enough passes can establish a sensor's elevation as well as a survey does.

## The Data

| **Source** | **What It Provides** | **Access** |
|---|---|---|
| SWOT, through [NASA Earthdata](https://search.earthdata.nasa.gov/) | *Water surface heights along each pass over the Gulf of Maine* | Free Earthdata account |
| [GMRI](https://gmri.org/) and [NERACOOS](https://neracoos.org/) gauge network | *Water level records from Maine's low-cost tide gauges* | Public [ERDDAP](https://data.neracoos.org/erddap/) |
| NOAA [CO-OPS](https://tidesandcurrents.noaa.gov/) reference stations | *Water levels with established datums at every Maine station NOAA still operates, and at Wells, which it removed in 2022* | Public API |
| The stakeholder | *Each sensor's surveyed elevation, and any series from before a gauge joined the ERDDAP* | Shared by hand |

[Where the Data Comes From](data.md) names the service behind each part of the station catalog, which gauges the catalog covers, and what the table still leaves empty.

## Reproducing the Work

Every stage of the work runs from the command line. [The Command Line](commands.md) names each `tidemark` subcommand, what it does, and what each of its parameters accepts, and [The Task Reference](tasks.md) names each `mise` task the development loop runs. Each page is written by hand around one block the code regenerates, so the reference on it says what the installed command and the task tree say.

## The Team

*Tidemark* is the work of Kaylee Faherty, Emma Morse, and James Parkington, advised by a faculty member at Northeastern University's [Roux Institute](https://roux.northeastern.edu/), with a researcher in the Coastal Dynamics Lab at the [Gulf of Maine Research Institute](https://gmri.org/) as the stakeholder.
