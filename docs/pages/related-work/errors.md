# Where the Comparison Can Go Wrong

A satellite can set a tide gauge's elevation only as well as the two instruments can be compared. ***Tidemark*** sets the height the [Surface Water and Ocean Topography](https://swot.jpl.nasa.gov/) (*SWOT*) satellite reports for a patch of water beside the distance a low-cost gauge measures down to it, and judges the outcome at [NOAA's reference gauges](https://tidesandcurrents.noaa.gov/), whose elevations are already known. An error can enter that comparison through the gauge's own measurement, the satellite's measurement, the height the sensor was installed at, or the water moving between the two readings. This page reports how published studies measured each one and worked around it, and says so where they are silent. None of it is a *Tidemark* result, since the project has none yet.

The table sets the sources side by side, and each section below expands one row.

| **Error Source** | **How It Shows Up in the Data** | **How Studies Handle It** | **Studies** |
|---|---|---|---|
| The gauge's own measurement | *Scatter from one reading to the next, which widens the spread across passes* | Pair two instruments, solve for each record's random error, and budget for the gauge's noise | [^lichtman2025] [^hay2025] [^zhu2025] [^watson2011] |
| The satellite's measurement | *A tilt and an offset across the swath that change from pass to pass* | Apply the crossover correction, use the reprocessed product, and model the water vapor near the coast | [^dibarboure2022] [^ubelmann2024] [^hay2025] [^gomezenri2026] |
| The sensor's installed height | *A constant offset at one gauge, which averaging never removes* | Level again after a disturbance, look for a step from orbit, and carry the offset as an unknown | [^ray2023] [^watson2011] [^piecuch2017] [^fan2026] |
| Water moving between the readings | *A difference that changes with the tide, the distance to the pixels, and the waves* | Read the gauge at the instant of the pass, take the median of nearby pixels, and keep one phase of the tide | [^lichtman2025] [^rong2026] [^vegagimenez2025] [^oelsmann2021] |

## The Gauge's Own Measurement

Around the Severn Estuary in the United Kingdom, the Level 3 heights that [AVISO](https://www.aviso.altimetry.fr/) builds from SWOT's own differed from a network of water level gauges by a root mean square (*the typical size of the gap between two records*) of **0.137 m** across every gauge compared, and by **0.102 m** once the network's low-cost gauges were left out[^lichtman2025].

### What Goes Wrong

A gauge's reading scatters around the true water level from one sample to the next, and it may also shift with the conditions around the sensor, which matters more, since such an error repeats rather than averaging away. Maine's low-cost gauges are ultrasonic and radar sensors that report the distance down to the water[^baranes2026], as [the station catalog](../sources/stations.md#reading-the-sensor-type) records gauge by gauge, and the open question for them is whether the temperature or the humidity of the air beneath a sensor moves that distance. The Severn study's low-cost gauges instead read the water level from navigation-satellite signals reflected off the surface[^lichtman2025], so the size of their scatter does not carry over.

### How It Has Been Measured

Every approach in the studies needs a second record of the same water. In Bass Strait, Australia, pairs of GNSS buoys (*floats that fix the sea surface's height from navigation satellites*) moored less than 400 m apart differed by a standard deviation of **6.5 mm**[^hay2025]. Along the coast of East Asia, triple collocation, which solves for the random error of each of three independent records without taking any as the truth, gave hourly tide gauges an error variance of 0.005 m² beside 0.010 m² for SWOT[^zhu2025].

Temperature appears once, as *"unresolved temperature related effects within the tide gauge"* among the possible causes of a 27 mm residual between an acoustic tide gauge in Bass Strait and a mooring offshore[^watson2011]. None of the studies measures what temperature or humidity does to an ultrasonic or a radar gauge, and the published account of Maine's network reports no accuracy figure for its sensors[^baranes2026].

### How Teams Work Around It

Most teams carry the gauge's noise inside the comparison rather than correcting it. The Severn team reported its result with and without the noisier gauges[^lichtman2025], and the authors of the Bass Strait comparison entered that 27 mm residual into their error budget as the gauge's precision[^watson2011]. A second Severn study treated its gauges as error free, which assigns its whole **13 cm** standard deviation to SWOT[^rong2026]. Maine's network allows the side-by-side test as well, since an ultrasonic and a radar gauge were installed together at Machias[^baranes2026], which [the station catalog](../sources/stations.md#the-machias-pair) carries as two datasets.

## The Satellite's Measurement

Over Bass Strait, the correction SWOT's product supplies for its tilt across the **swath** (*the strip of sea the radar maps on either side of the satellite's path*) reached **53 mm per kilometer**, more than 3 m across 60 km. With it applied, the mission's own Level 2 heights, in their reprocessed version, differed from nine GNSS buoys by a mean of −10.3 mm and a standard deviation of **33.3 mm** across single daily passes[^hay2025].

### What Goes Wrong

The errors in question come from the spacecraft rather than from the water. Imperfect knowledge of the satellite's roll to one side, of the radar's phase and timing, or of its mast's length becomes a height error with a known shape, meaning an offset for each half of the swath, a tilt, and a shallow curve[^dibarboure2022]. In flight, the tilt dominated, at about **60 cm** in its slow changes over the 120-day cycle of the Sun's angle to the orbit and about 15 cm at the period of one orbit, and the errors mattered only for patterns longer than about 1,000 km along the track[^ubelmann2024]. We read that as the gauges on one pass sharing most of whatever error is left.

### How It Has Been Measured

The in-flight figures come from comparing SWOT's heights across the swath with each other and with the satellite's nadir altimeter (*a conventional radar looking straight down*), a test that cannot detect an error both instruments share, such as one in the orbit[^ubelmann2024]. The Bass Strait buoys give an absolute check, because they observe the sea surface in the satellite's own reference frame, and against them the earlier product version had a mean of −102.2 mm and a standard deviation of 58.7 mm[^hay2025]. Drift is the part left open, in that none of the SWOT studies estimates a change in its heights over the years. Comparisons with the tide gauge network have exposed instrument problems in past altimeter records, a drifting water vapor radiometer among them[^ray2023].

### How Teams Work Around It

The correction is fitted at **crossovers**, the regions where a northbound and a southbound pass overlap, where the difference between the two cancels the slow part of the ocean and leaves the tilt and the curve to be estimated. In simulations before launch, it left 1.5 to 2.2 cm over the ocean, with the hard part being to tell the error from a real slope of the sea surface[^dibarboure2022]. The Level 2 product from [PO.DAAC](https://podaac.jpl.nasa.gov/) carries the correction as a separate field, which two of the teams added to the heights themselves[^hay2025][^gomezenri2026]. AVISO's Level 3 product instead applies a research correction, which left less variability than the Level 2 one in flight[^ubelmann2024]. Near the coast, a weather model's correction for the **wet troposphere** (*water vapor in the lower atmosphere, which delays the radar pulse*) matched the onboard radiometer's accuracy and kept many more valid cells, because land in the radiometer's view contaminates its reading[^gomezenri2026].

## The Sensor's Installed Height

At Rodrigues in the Indian Ocean, two calibration cables switched during a site visit in October 2013 made a radar gauge report the sea **43 mm** too high, and the cause came to light only after a comparison with satellite altimetry found a step of 32 ± 6 mm in the record[^ray2023].

### What Goes Wrong

Every height a gauge yields rests on [one surveyed number](../background/network.md), the elevation of its sensor above a **datum** (*the reference level that heights are measured from*). An error in that number is the same at every reading, so a gauge installed wrong is wrong constantly, and nothing in its own record reveals it. Against a satellite, it appears as a fixed offset at that gauge[^lichtman2025], which is the quantity *Tidemark* sets out to estimate.

Other constant errors look the same, as 12 NOAA gauges along the US East Coast show. Once moved onto SWOT's reference with [VDatum](https://vdatum.noaa.gov/) and its companion tools, each kept a mean difference of its own (*gauge minus SWOT*), from −0.371 m at Mayport to +0.252 m at Lake Worth Pier, which the authors put down to land in the radar's view, to the datum conversion, and to pixels as far as 50 km from the gauge[^fan2026].

### How It Has Been Measured

The Rodrigues step came from a method applied at ten gauges, which forms the satellite-minus-gauge series, removes the seasonal cycle, and fits the step and a linear trend together by least squares. The steps ran from 12 to 104 mm in one altimetry product and from 5 to 103 mm in the other. Altimetry alone cannot tell a lost reference level from sudden land movement, so each step was checked against nearby geodetic stations, which record land motion, and against maintenance records. A step of 1 to 2 cm is also detectable only where the satellite and the gauge record the same ocean signal, which is likeliest at small islands in the open ocean[^ray2023].

### How Teams Work Around It

The studies either send someone back to the site or keep the offset inside the analysis:

- A step found from orbit leads back to the station's records and equipment, where the Rodrigues fault was found and corrected, and an adjustment those records cannot explain stays out of the gauge archives[^ray2023].
- The Burnie gauge in Bass Strait is tied to benchmarks by regular **leveling** (*surveying a gauge's height against marks on land*), which was repeated after tug boats struck the gauge in January and July 2007[^watson2011].
- A Bayesian model of 36 gauges from the northeast coast of North America treats each gauge's datum offset as an unknown. On synthetic data, fixing the model's parameters made its 95 percent intervals hold the true values 77.1 percent of the time, against 95.6 percent with them free, and the datum parameters accounted for most of the loss[^piecuch2017].

However the offset is handled, it limits the error budget. At Bass Strait, the standard error of each altimeter's mean bias came to 2 to 4 mm, whereas the realistic total was 16 to 20 mm, dominated by errors in the reference's own datum, which do not average away[^watson2011].

## Water Moving Between the Readings

In the Severn Estuary, the tidal range grows by more than **1.5 m** between the gauges at Hinkley Point and Avonmouth[^lichtman2025], and the tide moved the water level by up to 60 cm within the 20 minutes an airborne laser survey took to cover what SWOT collects in 21 seconds[^rong2026].

### What Goes Wrong

The satellite and the gauge never measure the same water at the same instant. An altimeter cannot measure right at the coast, whereas a gauge often sits in a harbor or a river mouth[^lichtman2025], so sloping water separates the two. At Mayport in Florida, the nearest valid pixel lay only 1.06 km from a gauge in the lower estuary of the St. Johns River, yet the two differed by a root mean square of 0.459 m[^fan2026].

Waves affect the radar and the gauge in different ways. The troughs of waves bias the radar's measured range, which the **sea state bias** correction removes[^lichtman2025]. SWOT's sampling can also cross a train of waves, which left bands of difference from the laser survey of up to ±2 m at single pixels, whereas the standard deviation fell from 37 cm at pixels to 9 cm over areas of 1 km²[^rong2026]. At a gauge itself, breaking waves can raise the water, as at the atoll of Minamitorishima, where a gauge behind a reef saw wave setup at the meter level and was later moved[^ray2023]. None of the studies measures how waves beneath a downward-looking ultrasonic or radar gauge change its reading.

### How It Has Been Measured

The Severn team plotted the difference between SWOT and each gauge against the water level, a diagram long used to check one gauge against another. A slope in it showed a difference growing with the tide, which they traced to the distance between each gauge and the pixels, and a loop showed the rising and the falling tide disagreeing[^lichtman2025].

Other teams removed the tide from both records and tested how far from a gauge to take the satellite's points. Radii from 0.25 to 100 km around gauges in the Baltic, the North Sea, and the Gulf of Mexico gave the smallest differences between 40 and 60 km[^vegagimenez2025], whereas narrowing from 100 to 25 km lowered the spread by 22 and 13 percent on two tracks at Barcelona, where long-lived eddies far from the gauge had raised it[^gomezenri2026].

### How Teams Work Around It

The workarounds bring the two readings closer in time and in place before any height is compared:

- Each gauge is read at the instant of the pass, by interpolating a two-hour window of its readings in the Severn, and between the two 6-minute readings on either side along the US East Coast[^lichtman2025][^fan2026].
- Both Severn teams took the median of the pixels close to the gauge, within 6 km and 3 km, and the median outperformed every extrapolation the first team tried[^lichtman2025][^rong2026].
- Keeping only the rising tide and correcting that slope brought the individual Severn gauges to a root mean square between 0.059 and 0.150 m from SWOT[^lichtman2025].
- With older altimeters, keeping the 20 percent of points within 300 km that followed the gauge's record most closely made land-motion trends 15 percent more accurate than averaging all points within 250 km[^oelsmann2021].

A physical basis for the moving water has entered these designs through models, within limits. The method that found the Rodrigues step removes one model of the sea's response to wind and air pressure from both records, evaluated for the gauge at its exact position[^ray2023], yet in Bass Strait the global tide models missed the buoys' tide by a standard deviation of 59 to 76 mm, more toward the coast[^hay2025].

## Taking the Sources Together

The sources divide by whether more passes help, which is the division the Bass Strait error budget makes between errors that average with time and errors that do not[^watson2011]. Scatter in the gauge, noise in a single pass, and waves belong to the first kind, whereas an installed height that is off, a bias in the satellite, a datum conversion, and a mean slope between the gauge and its pixels all leave one constant offset[^lichtman2025][^fan2026]. That constant is what a comparison like *Tidemark*'s has to read as the sensor's elevation, so the work lies in ruling out the other constants.

A gauge whose elevation is already known shows what the comparison leaves over when the installation is not in doubt, which is the role [the station catalog](../sources/stations.md#anchors-and-targets) gives the NOAA gauges. An error that every gauge on a pass shares can also be solved for across a whole network at once, as a sky survey did for every night's calibration and every star's brightness, with the caution that a fit built on differences cannot set the overall level without references of known value[^padmanabhan2008].

The studies read here do not answer these questions:

- How temperature and humidity change what a low-cost ultrasonic or radar gauge records
- How waves beneath such a gauge change its reading
- Whether SWOT's heights drift over the years
- Whether a gauge's level can be set from orbit at all, rather than checked for a change

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^zhu2025]: Zhu et al. 2025. "Validation of Sea Level Anomalies From the SWOT Altimetry Mission Around the Coastal Regions of East Asia and the US West Coast." *Water* 17(21): 3066. <https://doi.org/10.3390/w17213066>

[^watson2011]: Watson et al. 2011. "Absolute Calibration in Bass Strait, Australia: TOPEX, Jason-1 and OSTM/Jason-2." *Marine Geodesy* 34(3–4): 242–260. <https://doi.org/10.1080/01490419.2011.584834>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^oelsmann2021]: Oelsmann et al. 2021. "The Zone of Influence: Matching Sea Level Variability From Coastal Altimetry and Tide Gauges for Vertical Land Motion Estimation." *Ocean Science* 17(1): 35–57. <https://doi.org/10.5194/os-17-35-2021>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>
