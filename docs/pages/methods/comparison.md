# Comparing the Two Elevations

The comparison the project's stakeholder, the Coastal Dynamics Lab at the Gulf of Maine Research Institute, asked for sets a Surface Water and Ocean Topography (*SWOT*) pass's water surface elevation against a gauge's, in the words a low-cost gauge's own record uses: the distance to water its sensor measures, the sensor elevation a survey establishes, and the water surface elevation the two give[^baranes2026]. The same comparison also checks a sensor elevation set from orbit, since the number it measures at a surveyed gauge is the error a pass would carry in setting the sensor elevation of a gauge no survey has reached.

## The Same Water Twice

A pass gives the water surface elevation $h_S$ from orbit, on NAVD 88 once the steps [From Samples to One Height](heights.md) sets out have run. A gauge gives its own as $h_g = z - d$, the sensor elevation $z$ less the distance to water $d$ the sensor measures, so the gauge's water surface elevation exists only once a survey has set $z$. Where a pass crosses a gauge, the two describe one surface at one moment, once [SWOT Against the Gauges](residuals.md) pairs the pass with the gauge's level at its instant. [Two Readings of One Surface](../background/network.md#two-readings-of-one-surface) draws how far each gauge's median residual sits from zero, and every pass behind it.

## The Residual and Its Parts

The residual is SWOT less the gauge, as [SWOT Against the Gauges](residuals.md) computes it,

$$\Delta = h_S - h_g = (h_S + d) - z,$$

so it also reads as how far the sensor elevation SWOT and the gauge's distance to water give, $h_S + d$, sits from the surveyed $z$. Fan and colleagues subtract the other way, the gauge less SWOT[^fan2026], so a mean difference they report carries the opposite sign of the same difference here. Each reading carries an error of its own, and the residual sums them as

$$\Delta = \epsilon_S - \epsilon_z + \epsilon_d + \epsilon_m,$$

and the offsets follow from it in five steps:

1. For pass $i$ at gauge $g$, the residual $\Delta_i$ holds SWOT's error $\epsilon_S$, the error $\epsilon_z$ in the sensor elevation the gauge's levels rest on, the gauge's error $\epsilon_d$ in the distance to water, and the mismatch $\epsilon_m$ in where and when the pass and the gauge read the water
2. The gauge's offset is $o_g = \operatorname{median}_{i \in g} \Delta_i$, taken over the passes the [robust screen](#each-gauge-s-statistics) keeps there, so it holds the median of that sum
3. At an anchor, whose vertical reference an agency established, all four parts remain: $\epsilon_z$ is the error of the agency's tie to NAVD 88, of the geoid, and of the land's rate, and $\epsilon_d$ is the gauge's own, which no page here bounds. An [uncertain anchor](residuals.md#screening-the-readings) such as Camp Ellis carries a larger $\epsilon_z$
4. The median anchor offset is $\bar{o} = \operatorname{median}_{a \in A} o_a$, over the anchors $A$ whose datum the comparison trusts, for one product and stream, since $\epsilon_S$ need not agree between Level 3 and Level 2. It holds the median of the four parts at the anchors and sets the comparison's zero within the anchors' own uncertainty rather than at a fixed point
5. At a network gauge, $o_g - \bar{o}$ for the same product and stream is the change SWOT reads in the sensor elevation the gauge's published levels rest on

The median of a gauge's residuals over the passes the [robust screen](#each-gauge-s-statistics) keeps is the gauge's **offset**, and the median of the offsets at the anchors whose datum the comparison trusts is the **median anchor offset**. At an anchor the offset measures SWOT itself, so the median anchor offset measures SWOT on this coast, whereas at a target the offset less the median anchor offset is the change SWOT measures in the sensor elevation the gauge's published levels rest on.

The word bias means two things in the papers the method draws on. Fan and colleagues call the signed mean difference between SWOT and a gauge the bias[^fan2026], whereas SWOT's calibration calls the systematic error that stays constant across one swath a bias[^dibarboure2022], which this site calls a pass's offset and tilt once the part growing with the cross-track distance is added[^ubelmann2024]. In the statistics below, bias names the mean difference alone.

## A Sensor Elevation From Orbit

At a gauge no survey has reached, the pass and the gauge's own distance to water give the sensor elevation $h_S + d$ directly, which carries $\epsilon_S + \epsilon_d + \epsilon_m$ and no survey error. The residuals at the anchors therefore bound SWOT's part and the mismatch only together with the anchors' own parts that step 3 names, as one sum, which is the part the comparison can settle before a new gauge's distance to water enters it.

## Each Gauge's Statistics

The `residuals` table summarizes each gauge's residuals by the statistics the published comparisons of SWOT with gauges report, every difference in centimeters:

- The mean difference as the bias, beside the standard deviation of the residuals about it[^fan2026]
- The root-mean-square difference and the mean absolute difference[^lichtman2025]
- The median and the median absolute deviation [SWOT Against the Gauges](residuals.md) draws, which a few stray passes barely move where the mean and the root-mean-square difference follow them
- The correlation, Pearson's, between each pass's height and the gauge's level paired with it, which measures how closely the two follow the tide they share rather than how far apart they sit

Every statistic reads only the passes a **robust screen** keeps at each gauge. The screen sets aside each pass whose residual sits more than three standard deviations from the median of every residual at the gauge read from the same product and stream, with the standard deviation read as the median absolute deviation of those residuals scaled by 1.4826, which equals the standard deviation of residuals that follow a normal curve while the passes it sets aside barely move it. Lichtman and colleagues counted a difference between SWOT and a gauge an outlier past three median absolute deviations, once its slope with the water level came out[^lichtman2025]. In each table of [Statistics and Biases](../findings/statistics.md), *"Passes"* counts the passes a row's statistics read and *"Screened"* the passes the screen sets aside, and the limit is the `max-deviations` setting, which [`tidemark run`](../reproduce/commands.md#tidemark-run) lists beside its default.

<!-- tidemark-comparison-outlined -->

[Statistics and Biases](../findings/statistics.md) sets out each gauge's statistics as the `residuals` table holds them, the anchors apart from the targets, and traces each target whose bias sits further below zero than the RMSD at any anchor to the gauge's own published level where a neighboring gauge accounts for it. A neighbor accounts for a bias where, on each side of the gauge's record, the gauge's level less the neighbor's lies within the largest anchor standard deviation of that side's median residual with its sign turned, reading the level after any step for both sides of a stepped record. [`mise run data:compare`](../reproduce/tasks.md#data) rebuilds the table, and that page's tables follow it through `mise run docs:render`.

<!-- /tidemark-comparison-outlined -->

## The Water the Pixels See

Every Level 3 Unsmoothed pixel within 5 km of Seavey Island lies 4.4 to 5.0 km from the gauge, in open water past the mouth of the Piscataqua River, while the gauge reads the river 4 to 5 km up a narrow tidal channel. The tide reaches the mouth earlier and higher, so without a correction the residual rises on the flood and falls on the ebb, and Seavey's RMS of 13.61 cm is the largest at the five NOAA anchors, set beside the 5 cm the network's survey protocol is designed to hold[^baranes2026]. The `heads` setting moves the gauge's level to the water its pixels see by adding a head at each pass's instant, the tide at the pixels less the tide at the gauge, which Seavey Island reads from one of two sources:

- NOAA's source takes the predicted tide the [CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) gives at a harmonic station near the pixels less the one it gives at the gauge, both on mean sea level and in GMT. Seavey Island takes [Fort Point](https://tidesandcurrents.noaa.gov/stationhome.html?id=8423898), a harmonic station with no subordinate offsets 2.55 km from the gauge and 2.34 km from the median of its pixels, so each prediction is the astronomical tide alone, with no weather and no SWOT value in it. NOAA removed the station in April 2020 and still publishes its constants, a vector average over 2008 to 2016.
- EC2015's source fits harmonic constants to the gauge's own six-minute record over the `fitted` days, which hold no pass instant, carries each fitted constituent to every pixel by the ratio of the EC2015 constants at the pixel and at the gauge, interpolated linearly on EC2015's mesh[^szpilka2016], and takes the median over the pass's pixels of the tide that gives at each pixel's own instant, less the fitted tide at the gauge at the pass's instant. EC2015 is free of charge, carries no warranty, and is not meant for navigation, and its terms name no open license, so `tidemark fetch tides` fetches it and no release carries it.

The setting reads FES2022's tide and GoMOFS's water level as two more sources, which [Moving a Height to the Gauge](tuning.md#moving-a-height-to-the-gauge) sets out as the transfers the sweep scores at every scored gauge.

The `traces` table keeps the gauge's own level beside the moved one, while the tide fit and the hourly levels between neighboring gauges read the gauge's own series. Neither source fits anything from SWOT, so each is scored at Seavey against the standard error of its RMS, which resamples whole tracks and counts each track by its passes. The score holds each gauge out in turn at the five NOAA anchors, with Machias and Bath scored apart, and reads both each pass and each gauge's datum. Over the 110 passes on tracks 35 and 313 in cycles 001 to 059, NOAA's source takes Seavey's RMS from 13.61 to 5.78 cm, a gain of 7.83 cm against a bar of 1.38 cm, and EC2015's takes it to 6.57 cm, a gain of 7.03 cm against 2.44 cm, with both tracks gaining. Under either, no other gauge and neither the anchors' datum nor the lab's gets worse beyond its own standard error, and Seavey takes NOAA's source, which scores better. These are held-out scores, while the `residuals` table gives the RMSD over all passes the screen keeps in each stream. At Seavey Island, the Level 3 RMSD is 5.90 cm for the reprocessed stream and 9.52 cm for the forward stream.

The correction has three limits:

- Seavey's median residual moves the network offset every other gauge is scored against, so a correction at Seavey alone shifts every other gauge's datum. Bar Harbor's datum clears its bar by 0.08 cm under NOAA's source and 0.12 cm under EC2015's, against a standard error of 0.37 cm.
- NOAA's source needs a harmonic station between a gauge and its pixels, and no other gauge on the network has one within 2 km that stands nearer its pixels than the gauge, since each such station stands at the gauge itself or farther from the pixels than the gauge does. EC2015's source is the route for a gauge without one.
- EC2015's source needs a model that resolves the water between a gauge and its pixels. At Bath, EC2015 puts the gauge's M2 about 14° later than NOAA's constants for its Bath station do, so Bath needs its own check before it takes a head.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^szpilka2016]: Szpilka et al. 2016. "Improvements for the Western North Atlantic, Caribbean and Gulf of Mexico ADCIRC Tidal Database (EC2015)." *Journal of Marine Science and Engineering* 4(4): 72. <https://doi.org/10.3390/jmse4040072>
