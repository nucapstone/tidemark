# The Unsurveyed Gauge

A coastal flood forecast reaches a Maine town only where a tide gauge can check it, and a new gauge tells a forecaster nothing until a survey crew has measured how high its sensor sits. ***Tidemark*** asks whether a satellite can supply that height instead. This page sets out what the survey is for and what it achieves, drawing on the 2026 account by the team who installed Maine's low-cost gauge network[^baranes2026].

## Forecast Coverage

The [National Weather Service](https://www.weather.gov/) offices in Gray and Caribou model the total water level along the whole Maine coast, yet they release a forecast only where a gauge or a human observer can validate the model. That left **16** forecast locations in the state when the network's installation began in late 2022. Coverage thins toward the rural east, which shows in how many Coastal Flood Warnings a county received between January 2006 and November 2025:

| **Region** | **Counties** | **Warnings per County** |
|---|---|---|
| Southern | *York and Cumberland* | 78 |
| Midcoast | *Sagadahoc, Lincoln, Knox, and Waldo* | 45 |
| Downeast | *Hancock and Washington* | 19 |

A gauge a few towns away is a poor stand-in, because the shape of the coast limits how far one reading applies. In the storm of January 2024, the new gauge at Machias recorded a peak **30 centimeters** above the nearest federal gauge, 20 kilometers to the east. That difference put the water over the Route 1 dike, which flood planning based on the distant gauge had assumed would hold.

## Two Kinds of Gauge

NOAA's [National Water Level Observation Network](https://oceanservice.noaa.gov/facts/nwlon.html) (*NWLON*) is the standard every other gauge is judged against. Its stations are built to track sea level rise to the millimeter, which makes them costly, and Maine has five of them. The low-cost gauges that [Hohonu](https://www.hohonu.io/) and Greenstream make give up that precision for a price a town can carry.

| **Gauge** | **Built For** | **Installation** | **Yearly Upkeep** |
|---|---|---|---|
| An NWLON station | *Long-term sea level trends and tidal datums* | \$75,000 to more than \$1,000,000 | \$25,000 to \$50,000 |
| A low-cost gauge | *Flood monitoring, forecasting, and local flood thresholds* | A sensor costing hundreds of dollars, beside the siting, the survey, and the staff time around it | For a Hohonu gauge, a subscription under which the maker replaces or upgrades a failing sensor |

The network's own team states that a low-cost series cannot measure long-term sea level change and may not be reliable enough for a high-consequence operational use. It runs the [QARTOD quality tests](../data/series.md#readings-and-flags) and publishes their flags beside the readings of every gauge but the one at Scarborough on the NERACOOS ERDDAP[^gmri2026] rather than dropping what they catch. [Inside the Station Catalog](../data/stations.md) describes how the project reads those gauges.

## Distance and Survey

A low-cost gauge is an ultrasonic or a radar sensor fixed above the water and looking down, and what it reports is the **distance** from the sensor down to the surface. That distance becomes a water surface elevation, a height that can be compared with a road, a dike, or a forecast, only once the **elevation of the sensor itself** is known.

The network's crews establish that elevation by survey, following the protocol the [Southeast Coastal Ocean Observing Regional Association](https://secoora.org/) (*SECOORA*) wrote for gauges of this kind:

1. Set GNSS receivers, which fix a position from navigation satellites such as GPS, over the site.
2. Measure the sensor against a benchmark, either an established one of the National Spatial Reference System or a new one fixed by a long static measurement processed afterward.
3. Tie in three control points on stable ground around the site.

The result places the sensor on the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*), the reference surveyors use for heights on land, and the protocol is designed to hold the total vertical uncertainty under **five centimeters**. The network's account does not report the uncertainty its own surveys reached, so five centimeters is the design goal an estimate from orbit has to meet rather than a measured figure.

That surveyed elevation is the number *Tidemark* estimates for each [target](../data/stations.md#anchors-and-targets) without a survey. The project's stakeholder, the Coastal Dynamics Lab at the Gulf of Maine Research Institute (*GMRI*), holds the elevations the network's surveys established, and the [station catalog](../data/stations.md#the-surveyed-elevation) keeps a column for them.

## Two Datums in Play

A surveyed gauge reports heights above NAVD 88, whereas the Weather Service's guidance gives the water level above mean lower low water (*MLLW*), one of the [tidal datums](https://tidesandcurrents.noaa.gov/datum_options.html) NOAA defines, which averages the lower of each day's two low tides. Correcting a forecast with a gauge therefore needs the offset between the two datums at that spot. Where a gauge stays wet through the whole tide, the team computed the offset from the gauge's own series with NOAA's [Tidal Analysis Datum Calculator](https://tidesandcurrents.noaa.gov/education/tech-assist/tools/). At Machias, where the site drains at low tide, they took it from NOAA's [VDatum](https://vdatum.noaa.gov/) model instead[^baranes2026].

The two sources do not always agree. At the Bath gauge, on a tidal river, the observation-based offset was **32 centimeters** less than the modeled VDatum offset, and the authors report on page 10 that it remains uncertain whether river influence, insufficient model resolution, or some other cause explains the discrepancy[^baranes2026]. We take that as a caution for our own work, since a height moved from one datum to another carries whatever error the offset does.

## The Height From Orbit

The [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) satellite measures the height of the water surface from orbit, against a reference of its own that has to be brought onto NAVD 88 before anything is compared. Where one of its passes crosses a gauge, the satellite's height for that patch of water and the gauge's distance down to it describe one surface at one moment, once the two are matched in time and place, so the two added together point at the sensor's elevation. The sketch below draws no measurement, and marks the water’s height above the datum *h*, the gauge’s distance down to the surface *d*, and the sensor’s elevation *z* the two add up to, so that $h + d = z$.

![A satellite above a stretch of water and a sensor on a dock, with the water’s height and the sensor’s reading stacked beside the dashed height the two of them add up to.](../figures/measurement_sum.svg)

A single pass is noisy, and a pass that also crosses an [anchor](../data/stations.md#anchors-and-targets), a NOAA station[^coops2026] or a USGS gauge[^usgs1994] whose elevation an agency has already established, shows how far that pass's own height is off. *Tidemark* tests whether enough passes, each checked against the anchors it crosses, settle on an answer as close as the survey's, as the [front page](../index.md) sets out in brief.

## Two Readings of One Surface

Where a pass crosses a gauge, SWOT's water surface elevation $h_S$ and the gauge's own $h_g = z - d$ read the same water, and the [comparison of the two elevations](../methods/comparison.md) takes the residual $\Delta = h_S - h_g$, SWOT less the gauge, at each pass. The figure below asks how many of those passes a target needs before its median residual is known to within a goal, with the survey's design goal from [Distance and Survey](#distance-and-survey) among the choices.

For each target, the figure reads the passes in the order SWOT made them, keeping those the [robust screen](../methods/comparison.md#each-gauge-s-statistics) leaves once it has set aside each pass whose residual sits far from the gauge's median. Each column marks the first pass from which the 95% interval around the target's median stays within the goal. That interval reads the median's place among the ordered residuals[^thompson1936], so it holds whatever shape the residuals' spread takes. It exists from the sixth pass, and a target whose interval never settles draws a hatched column.

A tick across each column shows how much that count depends on the order the passes arrive in, marking the pass from which 90% of sixty random orderings of the same passes keep their median within the goal of the median after every pass. The picked target's median and interval after each pass are drawn beside the orderings' own settling points. A pin on the coast picks a target, and [`mise run data:compare`](../reproduce/tasks.md#data) regenerates the tables the figure draws.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^gmri2026]: Gulf of Maine Research Institute & Brown University 2026. "NERACOOS ERDDAP." *Northeastern Regional Association of Coastal Ocean Observing Systems*. <https://data.neracoos.org/erddap/>.

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

[^usgs1994]: United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>.

[^thompson1936]: Thompson 1936. "On Confidence Ranges for the Median and Other Expectation Distributions for Populations of Unknown Distribution Form." *The Annals of Mathematical Statistics* 7(3): 122–128. <https://doi.org/10.1214/aoms/1177732502>
