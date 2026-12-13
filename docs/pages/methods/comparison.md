# Comparing the Two Elevations

The comparison the stakeholder asked for sets a Surface Water and Ocean Topography (*SWOT*) pass's water surface elevation against a gauge's, in the words a low-cost gauge's own record uses: the distance to water its sensor measures, the sensor elevation a survey establishes, and the water surface elevation the two give[^baranes2026]. The same comparison also checks a sensor elevation set from orbit, since the number it measures at a surveyed gauge is the error a pass would carry in setting the sensor elevation of a gauge no survey has reached.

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

[Statistics and Biases](../findings/statistics.md) sets out each gauge's statistics as the `residuals` table holds them, the anchors apart from the targets, and traces each target whose bias sits further below zero than the RMSD at any anchor to the gauge's own published level where a neighboring gauge accounts for it, meaning on each side of the gauge's record its level less the neighbor's lies, less the neighbor's own median residual, within the largest anchor standard deviation of its median residual with the sign turned. Rebuild the table with [`mise run data:compare`](../reproduce/tasks.md#data), and that page's tables follow it through `mise run docs:render`.

<!-- /tidemark-comparison-outlined -->

## The Water the Pixels See

Every Level 3 Unsmoothed pixel within 5 km of Seavey Island lies 4.4 to 5.0 km from the gauge, in open water past the mouth of the Piscataqua River, while the gauge reads the river 4 to 5 km up a narrow tidal channel. The tide reaches the mouth earlier and higher, so without a correction the residual rises on the flood and falls on the ebb, and Seavey's RMS of 13.61 cm is the largest at the five NOAA anchors, set beside the 5 cm the network's survey protocol is designed to hold[^baranes2026]. The `heads` setting moves the gauge's level to the water its pixels see by adding a head at each pass's instant, the tide at the pixels less the tide at the gauge, read from one of two sources:

- NOAA's source takes the predicted tide the [CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) gives at a harmonic station near the pixels less the one it gives at the gauge, both on mean sea level and in GMT. Seavey Island takes [Fort Point](https://tidesandcurrents.noaa.gov/stationhome.html?id=8423898), a harmonic station with no subordinate offsets 2.55 km from the gauge and 2.34 km from the median of its pixels, so each prediction is the astronomical tide alone, with no weather and no SWOT value in it. NOAA removed the station in April 2020 and still publishes its constants, a vector average over 2008 to 2016.
- EC2015's source fits harmonic constants to the gauge's own six-minute record over the `fitted` days, which hold no pass instant, carries each fitted constituent to every pixel by the ratio of the EC2015 constants at the pixel and at the gauge, interpolated linearly on EC2015's mesh[^szpilka2016], and takes the median over the pass's pixels of the tide that gives at each pixel's own instant, less the fitted tide at the gauge at the pass's instant. EC2015 is free of charge, carries no warranty, and is not meant for navigation, and its terms name no open license, so `tidemark fetch tides` fetches it and no release carries it.

The `traces` table keeps the gauge's own level beside the moved one, while the tide fit and the hourly levels between neighboring gauges read the gauge's own series. Neither source fits anything from SWOT, so each is scored at Seavey by the pass-counted, track-clustered standard error of its RMS, held out by gauge at the five NOAA anchors with Machias and Bath scored apart, both per pass and as each gauge's datum. Over the 110 passes on tracks 35 and 313 in cycles 001 to 059, NOAA's source takes Seavey's RMS from 13.61 to 5.78 cm, a gain of 7.83 cm against a bar of 1.38 cm, and EC2015's takes it to 6.57 cm, a gain of 7.03 cm against 2.44 cm, with both tracks gaining. Under either, no other gauge and neither the anchors' datum nor the lab's gets worse beyond its own standard error, and Seavey takes NOAA's source, which scores better. These figures are that held-out score. The comparison table's RMSD is the plain RMS over every pass the screen keeps, so it reads Seavey at 5.95 cm, from 13.85 cm before the move.

The correction has three limits:

- Seavey's median residual moves the network offset every other gauge is scored against, so a correction at Seavey alone shifts every other gauge's datum. Bar Harbor's datum clears its bar by 0.08 cm under NOAA's source and 0.12 cm under EC2015's, against a standard error of 0.37 cm.
- NOAA's source needs a harmonic station between a gauge and its pixels, and no other gauge on the network has one within 2 km that stands nearer its pixels than the gauge, since each such station stands at the gauge itself or farther from the pixels than the gauge does. EC2015's source is the route for a gauge without one.
- EC2015's source needs a model that resolves the water between a gauge and its pixels. At Bath, EC2015 puts the gauge's M2 about 14° later than NOAA's constants for its Bath station do, so Bath needs its own check before it takes a head.

## The Error a Pass Shares

An overpass carries one error to every gauge it crosses, and nothing in a pass's height at a gauge removes it, about 37 percent of the anchors' per-pass squared error. The `shared_pass` setting, on by default, estimates it from the residuals of the passes before it. Robust principal component analysis[^candes2011][^zhou2010] lays every gauge's departures out by overpass and splits them into a low-rank part the overpass shares and a sparse part of gross departures at single gauges. The correction at a pass is the negative of its low-rank part, which the `traces` table holds as `shared` beside the uncorrected `residual`, so the uncorrected height stays in the shipped tables, and the scores subtract it from each height.

The fit at each cycle reads only earlier cycles and the other gauges' readings of the same overpass, so it never reads the residual it corrects:

- A gauge enters the panel with at least 10 earlier passes and a median residual within 20 cm of zero, each departure being the residual less that median
- The sparse part's threshold is the panel's median absolute deviation scaled by 1.4826, and the low-rank part's starts at half the panel's largest singular value and halves twice, each fit starting from the one before
- No slope or scale is fitted to the result, since the gauge's own earlier departures are in the panel, and a gauge outside the panel keeps a correction of zero

The correction leaves the reduction, the radius, the tide difference at Seavey Island, and the level step at Jonesport unchanged. Each of the five scored anchors is held out in turn against the median of the other anchors' median residuals, and the gain is the per-pass RMS without the correction less the RMS with it, over cycles 001 to 059. Its standard error is clustered by overpass and by gauge and track at once[^cameron2011], and the gain clears twice that standard error. No scored gauge's per-pass RMS or absolute datum, and none of the anchors', river gauges', or network's pooled RMS and datum RMS, is worse beyond its own standard error. The score holds within these limits:

- At the anchors over cycles 001 to 059 the gain was 0.675 cm at a standard error of 0.182 and a t of +3.71, and none of 99 runs on cycle-shifted residuals scored as high, a p of 0.010
- Every Maine gauge's cycles 001 to 059 were read before the correction and its thresholds were chosen, so only the 13 NOAA gauges outside Maine, 10 of them scorable, tested it blind
- At those 10 gauges the gain was 0.552 cm (standard error 0.170), with 8 gauges gaining, every gauge left out in turn still clearing, and no harm across every gauge, without Port Clyde, or without Port Clyde and the gauges whose datum lies past 20 cm
- The narrowest harm margin there is 0.022 cm, where the datum of NOAA station 8447636 moved 0.579 cm against its standard error of 0.601 cm, and the next is 0.376 cm at station 8449130
- Fitted on cycles 001 to 029 alone, the correction moved Bar Harbor's datum over cycles 030 to 044 by 0.752 cm, equal to its standard error within 0.0001 cm, and moved it closer to zero over cycles 045 to 059
- The low-rank part fitted with no sparse part gained 0.145 cm more at the outside gauges (standard error 0.097), a tie, but moved the datums of stations 8447386 and 8447636 beyond their standard errors
- The thresholds were chosen from 28 pairs with cycles 001 to 029 in view, on the spread of the sparse part's bootstrap gain rather than its mean, which was negative at the chosen pair

The ridge weights across gauges, a per-gauge Kalman consensus, and two factor models of the same error each moved datums at the outside gauges beyond their standard errors. [#596](https://github.com/nucapstone/tidemark/issues/596) holds the correction, and [Corrections That Did Not Hold](../findings/corrections.md) lists the tries beside it.

[^candes2011]: Candès et al. 2011. "Robust Principal Component Analysis?" *Journal of the ACM* 58(3): 1-37. <https://doi.org/10.1145/1970392.1970395>

[^zhou2010]: Zhou et al. 2010. "Stable Principal Component Pursuit." *2010 IEEE International Symposium on Information Theory*: 1518-1522. <https://doi.org/10.1109/ISIT.2010.5513535>

[^cameron2011]: Cameron et al. 2011. "Robust Inference With Multiway Clustering." *Journal of Business & Economic Statistics* 29(2): 238-249. <https://doi.org/10.1198/jbes.2010.07136>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^szpilka2016]: Szpilka et al. 2016. "Improvements for the Western North Atlantic, Caribbean and Gulf of Mexico ADCIRC Tidal Database (EC2015)." *Journal of Marine Science and Engineering* 4(4): 72. <https://doi.org/10.3390/jmse4040072>
