# Comparing the Two Elevations

The comparison the stakeholder asked for sets a Surface Water and Ocean Topography (*SWOT*) pass's water surface elevation against a gauge's, in the words a low-cost gauge's own record uses: the distance to water its sensor measures, the sensor elevation a survey establishes, and the water surface elevation the two give[^baranes2026]. The same comparison also checks a sensor elevation set from orbit, since the number it measures at a surveyed gauge is the error a pass would carry in setting the sensor elevation of a gauge no survey has reached.

## The Same Water Twice

A pass gives the water surface elevation $h_S$ from orbit, on NAVD 88 once the steps [From Samples to One Height](heights.md) sets out have run. A gauge gives its own as $h_g = z - d$, the sensor elevation $z$ less the distance to water $d$ the sensor measures, so the gauge's water surface elevation exists only once a survey has set $z$. Where a pass crosses a gauge, the two describe one surface at one moment, once [SWOT Against the Gauges](residuals.md) pairs the pass with the gauge's level at its instant. [Two Readings of One Surface](../background/network.md#two-readings-of-one-surface) draws how far each gauge's median residual sits from zero, and every pass behind it.

## The Residual and Its Parts

The residual is SWOT less the gauge, as [SWOT Against the Gauges](residuals.md) computes it,

$$\Delta = h_S - h_g = (h_S + d) - z,$$

so it also reads as how far the sensor elevation SWOT and the gauge's distance to water give, $h_S + d$, sits from the surveyed $z$. Fan and colleagues subtract the other way, the gauge less SWOT[^fan2026], so a mean difference they report carries the opposite sign of the same difference here. Each reading carries an error of its own, and the residual sums them as

$$\Delta = \epsilon_S - \epsilon_z + \epsilon_d + \epsilon_m,$$

for SWOT's error $\epsilon_S$, the survey's error $\epsilon_z$, the gauge's error in the distance to water $\epsilon_d$, and the mismatch $\epsilon_m$ in where and when the pass and the gauge read the water. An agency established the vertical reference of each NOAA station and USGS gauge, whose levels the comparison holds as the standard, so at one of those anchors $\epsilon_z$ and $\epsilon_d$ drop out and only $\epsilon_S$ and $\epsilon_m$ remain, except at an [uncertain anchor](residuals.md#screening-the-readings) such as Camp Ellis, whose NAVD 88 offset carries an uncertainty of its own. The anchors also fix the comparison's zero point, the one constant that shifting every elevation by the same amount would leave open, much as standard stars fix the zero point of a survey's brightness scale[^padmanabhan2008].

The word bias means two things in the papers the method draws on. Fan and colleagues call the signed mean difference between SWOT and a gauge the bias[^fan2026], whereas SWOT's calibration calls the systematic error that stays constant across one swath a bias[^dibarboure2022], which this site calls a pass's offset and tilt once the part growing with the cross-track distance is added[^ubelmann2024]. In the statistics below, bias names the mean difference alone.

## A Sensor Elevation From Orbit

At a gauge no survey has reached, the pass and the gauge's own distance to water give the sensor elevation $h_S + d$ directly, which carries $\epsilon_S + \epsilon_d + \epsilon_m$ and no survey error. The residuals at the anchors therefore measure the part of that error SWOT and the mismatch contribute, which is the part the comparison can settle before a new gauge's distance to water enters it.

## Each Gauge's Statistics

The `residuals` table summarizes each gauge's residuals by the statistics the published comparisons of SWOT with gauges report, every difference in centimeters:

- The mean difference as the bias, beside the standard deviation of the residuals about it[^fan2026]
- The root-mean-square difference and the mean absolute difference[^lichtman2025]
- The median and the median absolute deviation [SWOT Against the Gauges](residuals.md) draws, which a few stray passes barely move where the mean and the root-mean-square difference follow them
- The correlation, Pearson's, between each pass's height and the gauge's level paired with it, which measures how closely the two follow the tide they share rather than how far apart they sit

Every statistic reads only the passes a **robust screen** keeps at each gauge. The screen sets aside each pass whose residual sits more than three standard deviations from the median of every residual at the gauge, with the standard deviation read as the median absolute deviation of those residuals scaled by 1.4826, which equals the standard deviation of residuals that follow a normal curve while the passes it sets aside barely move it. Lichtman and colleagues counted a difference between SWOT and a gauge an outlier past three median absolute deviations, once its slope with the water level came out[^lichtman2025]. In each table below, *"Passes"* counts the passes a row's statistics read and *"Screened"* the passes the screen sets aside, and the limit is the `max-deviations` setting, which [`tidemark run`](../reproduce/commands.md#tidemark-run) lists beside its default.

Rebuild the table with [`mise run data:compare`](../reproduce/tasks.md#data), and the tables below follow it through `mise run docs:render`.

### At the Anchors

<!-- tidemark-statistics-anchors -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| Bar Harbor | 163 | 2 | 3.5 | 3.9 | 5.2 | 4.2 | 3.0 | 2.6 | 0.999 |
| Cutler Farris Wharf | 135 | 1 | 1.9 | 5.8 | 6.1 | 4.8 | 1.9 | 4.2 | 0.999 |
| Eastport | 112 | 2 | 0.4 | 5.8 | 5.7 | 4.6 | 1.1 | 3.7 | 1.000 |
| Portland | 162 | 2 | 6.2 | 4.2 | 7.5 | 6.5 | 5.9 | 2.6 | 0.999 |
| Saco River at Camp Ellis near Saco | 160 | 5 | 4.2 | 5.3 | 6.8 | 5.3 | 3.3 | 3.3 | 0.999 |
| Seavey Island | 112 | 0 | 2.7 | 13.7 | 13.9 | 11.8 | 2.9 | 10.4 | 0.992 |

<!-- /tidemark-statistics-anchors -->

### At the Targets

<!-- tidemark-statistics-targets -->

| **Gauge** | **Passes** | **Screened** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|---|
| Apprenticeshop, Rockland | 43 | 9 | 8.3 | 6.5 | 10.5 | 8.7 | 6.9 | 3.7 | 0.998 |
| Cape Neddick River at Shore Road, York | 135 | 10 | 6.4 | 4.6 | 7.9 | 6.7 | 5.9 | 3.0 | 0.999 |
| Chebeague Island | 108 | 0 | 3.0 | 6.7 | 7.3 | 6.0 | 3.5 | 4.3 | 0.998 |
| Damariscotta River, East Boothbay | 35 | 1 | 14.3 | 5.8 | 15.4 | 14.3 | 12.6 | 3.9 | 0.999 |
| Department of Marine Resources, Boothbay Harbor | 107 | 3 | 4.5 | 4.9 | 6.6 | 5.2 | 4.3 | 3.1 | 0.999 |
| Fore River, Portland | 127 | 18 | −3.3 | 13.4 | 13.7 | 10.1 | −2.4 | 6.8 | 0.991 |
| Fort Popham, Phippsburg | 23 | 0 | 1.5 | 8.6 | 8.5 | 6.6 | 0.2 | 5.1 | 0.997 |
| Jordan's Pier, Milbridge | 81 | 5 | −67.9 | 5.8 | 68.1 | 67.9 | −68.3 | 3.4 | 0.999 |
| Kennebunkport | 69 | 1 | 0.5 | 4.8 | 4.7 | 3.9 | 0.9 | 3.4 | 0.999 |
| Lindsey Brook, Rockland | 9 | 0 | −291.6 | 90.3 | 303.7 | 291.6 | −317.3 | 67.9 | 0.415 |
| Machias, radar | 78 | 6 | 14.0 | 17.6 | 22.4 | 16.3 | 8.8 | 9.8 | 0.994 |
| Machias, ultrasonic | 75 | 15 | 10.9 | 13.7 | 17.5 | 12.7 | 6.9 | 6.7 | 0.996 |
| Maine Maritime Museum, Bath | 81 | 1 | 2.6 | 20.2 | 20.2 | 17.2 | 7.1 | 14.9 | 0.969 |
| Port Clyde, St. George | 178 | 13 | 4.1 | 4.7 | 6.3 | 5.0 | 3.5 | 3.4 | 0.999 |
| Rockland Public Landing, Rockland | 8 | 2 | 5.0 | 3.8 | 6.2 | 5.5 | 5.8 | 2.1 | 1.000 |
| Stonington Harbor | 48 | 0 | −74.9 | 4.9 | 75.1 | 74.9 | −75.8 | 3.4 | 0.999 |
| Town Pier, Jonesport | 73 | 7 | −54.4 | 19.1 | 57.6 | 54.4 | −46.9 | 8.1 | 0.988 |

<!-- /tidemark-statistics-targets -->

### Passes Far Above the Water

The passes along one or two of SWOT's tracks over four gauges read far above the water. At Camp Ellis, every one of the 37 passes with the pass number 35 sits between 237 and 255 m above the gauge's level, and the screen sets aside all of them and 2 more, leaving a bias of 4.6 cm beside a median of 3.5 cm, where the 37 passes kept would carry the bias to about 45 m. At each of the two Machias gauges, the 9 passes with the pass number 7 sit between 153 and 166 m above the level, and once the screen sets them aside with 3 more at the radar and 4 more at the ultrasonic sensor, the bias falls from about 15 and 14 m to about 31 cm, beside medians of 20.1 and 16.2 cm. At Bucksport, the 26 passes with the pass numbers 242 and 313 sit between 98 and 173 m above the gauge's level and outnumber the 20 others, so the median of every residual there lands about 107 m above the gauge and their median absolute deviation reaches about 64 m. The screen measures each pass's distance from that median in units of that deviation, so it keeps every pass at Bucksport and leaves its bias at about 73 m, because a screen measured from the median cannot set aside the gross passes at a gauge where they are the majority.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
