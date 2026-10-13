# The Four Error Sources

A satellite can set a tide gauge's elevation only as well as the two instruments can be compared. ***Tidemark*** sets the height the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) satellite reports for a patch of water beside the distance a low-cost gauge measures down to it, checks each pass against [NOAA's stations](https://tidesandcurrents.noaa.gov/) and the USGS gauges in the estuaries, whose elevations are already known, and measures how far each low-cost gauge's answer falls from its own survey. An error can enter that comparison through the gauge's own measurement, the satellite's measurement, the height the sensor was installed at, or the water moving between the two readings, and this page reports how published studies measured each one and worked around it, none of it a *Tidemark* result.

One drawing holds all four, numbered as the table below numbers them, and `mise draw` writes it from the module that draws it.

![A satellite images the sea in two swaths that stop short of a pier, where a sensor reads the distance down to the same water. The water’s height is drawn solid and the sensor’s height dashed from a datum, numbered 1 to 4 where each error in the table below enters.](../figures/error_sources.svg)

Each row of the table links the page that takes its source in full.

| **#** | **Error Source** | **How It Shows Up in the Data** | **How Studies Handle It** | **Studies** |
|---|---|---|---|---|
| 1 | [The gauge's own measurement](gauge.md) | *Scatter from one reading to the next, beside a shift with the conditions that averaging never removes* | Pair two instruments, solve for each series' random error, correct the speed of sound for the air temperature, and budget for the gauge's noise | [^lichtman2025] [^hay2025] [^zhu2025] [^watson2011] [^theodoro2023] [^panagopoulos2021] [^bae2019] |
| 2 | [The satellite's measurement](satellite.md) | *A tilt and an offset across the swath that change from pass to pass* | Apply the crossover correction, use the reprocessed product, and model the water vapor near the coast | [^dibarboure2022] [^ubelmann2024] [^hay2025] [^gomezenri2026] [^rong2026] [^fan2026] [^chen2026] |
| 3 | [The sensor's installed height](height.md) | *A constant offset at one gauge, which averaging never removes* | Level again after a disturbance, look for a step from orbit, and carry the offset as an unknown | [^ray2023] [^watson2011] [^piecuch2017] [^fan2026] |
| 4 | [Water moving between the readings](water.md) | *A difference that changes with the tide, the distance to the pixels, and the waves* | Read the gauge at the instant of the pass, take the median of nearby pixels, and keep one phase of the tide | [^lichtman2025] [^rong2026] [^vegagimenez2025] [^oelsmann2021] [^fan2026] |

## One Study's Budget

Before comparing SWOT with the gauges around the Severn Estuary, the team there listed what each source could add in that estuary, drawing most figures from earlier work, and their list falls into the same four rows[^lichtman2025]. The gauge's own scatter is the one row it leaves out.

| **Source** | **Their Estimate** | **Row** |
|---|---|---|
| The satellite's orbit | *About 1 cm* | 2 |
| Residual error in the spacecraft's roll, the length of its antenna mast, and the drift between its two radar channels | *A few cm* | 2 |
| The dry and wet troposphere corrections | *A few cm to tens of cm* | 2 |
| The leveling of each gauge and the motion of the structure it stands on | *0.1 m* | 3 |
| The EGM2008 geoid that both series are moved onto | *5 to 10 cm* | 3 |
| Land moving under the gauges | *About 1 cm over ten years* | 3 |
| Shallow water, waves, wind, tides trapped against the coast, intertidal flats, and river outflow | *Up to tens of cm* | 4 |
| The sea state bias correction, from an algorithm not tuned to the coast | *A few cm, since the waves there are small* | 4 |
| Currents and waves moving the water during the measurement | *Under 1 cm* | 2 |

## Taking the Sources Together

The sources divide by whether more passes help, which is the division the Bass Strait error budget makes between errors that average with time and errors that do not[^watson2011]. Scatter in the gauge, noise in a single pass, and waves belong to the first kind, whereas an installed height that is off, a bias in the satellite, a datum conversion, and a mean slope between the gauge and its pixels all leave one constant offset[^lichtman2025]. That constant is what a comparison like *Tidemark*'s has to read as the sensor's elevation, so the work lies in ruling out the other constants. A gauge's own reading sits on both sides of that division, since its scatter averages away, while the shift the conditions around its sensor produce repeats instead, which [The Gauge’s Reading](gauge.md) takes in full.

The gauges whose elevations are already known, which [the station catalog](../sources/coverage.md#anchors-and-targets) holds as anchors, show what the comparison leaves over when the installation is not in doubt. An error that every gauge on a pass shares can also be solved for across a whole network at once, as one sky-wide fit did for every night's calibration and every star's brightness, with the caution that a fit built on differences cannot set the overall level without references of known value[^padmanabhan2008].

Two field tests measure what the air temperature does to a low-cost ultrasonic water level sensor, and one of them tests the model whose datasheet Hohonu lists for its ultrasonic sensors, which still tracked the air temperature after its own correction[^theodoro2023][^panagopoulos2021]. One test channel left about 2 cm of scatter in an ultrasonic sensor's readings, which its authors attribute to waves, citing earlier work[^bae2019]. None of the studies read here measures what humidity does to a low-cost ultrasonic gauge's reading, whether waves bias it, or what temperature or waves do to a radar gauge, checks SWOT's heights against an independent reference over the years for a drift, although KaRIn's own calibration showed no trend over more than a year[^chen2026], or sets a gauge's level from orbit rather than checking it for a change from a number a survey already fixed. The Severn and East Coast teams did measure each gauge's constant offset from SWOT, the quantity *Tidemark* estimates, but read it as an error to explain, and at a single gauge it holds the survey's error and any fixed bias in the satellite together, which their comparisons left unseparated[^lichtman2025][^fan2026].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^zhu2025]: Zhu et al. 2025. "Validation of Sea Level Anomalies From the SWOT Altimetry Mission Around the Coastal Regions of East Asia and the US West Coast." *Water* 17(21): 3066. <https://doi.org/10.3390/w17213066>

[^watson2011]: Watson et al. 2011. "Absolute Calibration in Bass Strait, Australia: TOPEX, Jason-1 and OSTM/Jason-2." *Marine Geodesy* 34(3–4): 242–260. <https://doi.org/10.1080/01490419.2011.584834>

[^theodoro2023]: Theodoro et al. 2023. "Low-Cost Ultrasonic Sensors for In-Field Experimentation Data Collection." *Ciência e Agrotecnologia* 47: e013422. <https://doi.org/10.1590/1413-7054202347013422>

[^panagopoulos2021]: Panagopoulos et al. 2021. "Assessment of an Ultrasonic Water Stage Monitoring Sensor Operating in an Urban Stream." *Sensors* 21(14): 4689. <https://doi.org/10.3390/s21144689>

[^bae2019]: Bae & Ji 2019. "Outlier Detection and Smoothing Process for Water Level Data Measured by Ultrasonic Sensor in Stream Flows." *Water* 11(5): 951. <https://doi.org/10.3390/w11050951>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^chen2026]: Chen et al. 2026. "Static Calibration of the KaRIn Radar for the SWOT Mission." *IEEE Transactions on Geoscience and Remote Sensing* 64: 5209715. <https://doi.org/10.1109/TGRS.2026.3698772>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^oelsmann2021]: Oelsmann et al. 2021. "The Zone of Influence: Matching Sea Level Variability From Coastal Altimetry and Tide Gauges for Vertical Land Motion Estimation." *Ocean Science* 17(1): 35–57. <https://doi.org/10.5194/os-17-35-2021>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>
