# Comparing the Two Elevations

The comparison the stakeholder asked for sets a Surface Water and Ocean Topography (*SWOT*) pass's water surface elevation against a gauge's, in the words a low-cost gauge's own record uses: the distance to water its sensor measures, the sensor elevation a survey establishes, and the water surface elevation the two give[^baranes2026]. The same comparison also checks a sensor elevation set from orbit, since the number it measures at a surveyed gauge is the error a pass would carry in setting the sensor elevation of a gauge no survey has reached.

## The Same Water Twice

A pass gives the water surface elevation $h_S$ from orbit, on NAVD 88 once the steps [From Samples to One Height](heights.md) sets out have run. A gauge gives its own as $h_g = z - d$, the sensor elevation $z$ less the distance to water $d$ the sensor measures, so the gauge's water surface elevation exists only once a survey has set $z$. Where a pass crosses a gauge, the two describe one surface at one moment, once [SWOT Against the Gauges](residuals.md) pairs the pass with the gauge's level at its instant. [The Height From Orbit](../background/network.md#the-height-from-orbit) draws the one surface reached both ways beside the sum $h + d = z$.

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

Rebuild the table with [`mise run data:compare`](../reproduce/tasks.md#data), and the tables below follow it through `mise run docs:render`.

### At the Anchors

<!-- tidemark-statistics-anchors -->

| **Gauge** | **Passes** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|
| Bar Harbor | 165 | 3.7 | 4.2 | 5.5 | 4.4 | 3.0 | 2.6 | 0.999 |
| Cutler Farris Wharf | 136 | 2.2 | 6.9 | 7.2 | 5.1 | 2.0 | 4.2 | 0.999 |
| Eastport | 123 | −2.6 | 22.1 | 22.1 | 8.2 | 0.6 | 4.1 | 0.993 |
| Portland | 163 | 6.6 | 4.8 | 8.1 | 6.8 | 6.1 | 2.7 | 0.999 |
| Saco River at Camp Ellis near Saco | 201 | 4527.2 | 9547.6 | 10545.1 | 4528.4 | 5.2 | 4.7 | 0.022 |
| Seavey Island | 163 | 5.7 | 22.5 | 23.2 | 16.8 | 4.8 | 11.8 | 0.968 |

<!-- /tidemark-statistics-anchors -->

### At the Targets

<!-- tidemark-statistics-targets -->

| **Gauge** | **Passes** | **Bias** | **Standard Deviation** | **RMSD** | **Mean Absolute** | **Median** | **MAD** | **Correlation** |
|---|---|---|---|---|---|---|---|---|
| Apprenticeshop, Rockland | 51 | 41.2 | 113.4 | 119.6 | 42.3 | 8.2 | 4.9 | 0.729 |
| Cape Neddick River at Shore Road, York | 144 | 1.0 | 36.4 | 36.3 | 11.8 | 5.4 | 3.4 | 0.933 |
| Chebeague Island | 107 | 3.3 | 6.9 | 7.6 | 6.1 | 3.5 | 4.3 | 0.998 |
| Damariscotta River, East Boothbay | 35 | 15.2 | 7.2 | 16.8 | 15.2 | 14.4 | 3.9 | 0.998 |
| Department of Marine Resources, Boothbay Harbor | 109 | 4.3 | 14.8 | 15.4 | 7.2 | 4.4 | 3.4 | 0.989 |
| Fore River, Portland | 144 | 90.1 | 121.4 | 150.8 | 90.8 | 53.1 | 26.9 | 0.652 |
| Fort Popham, Phippsburg | 22 | 2.1 | 8.3 | 8.4 | 6.4 | 0.7 | 5.3 | 0.997 |
| Jordan's Pier, Milbridge | 91 | −94.2 | 319.7 | 331.6 | 144.7 | −67.2 | 4.3 | 0.302 |
| Kennebunkport | 69 | 0.9 | 5.1 | 5.2 | 4.1 | 1.1 | 3.1 | 0.999 |
| Lindsey Brook, Rockland | 8 | −248.2 | 112.1 | 269.4 | 248.2 | −251.7 | 82.6 | 0.225 |
| Machias, radar | 95 | 1519.7 | 4614.6 | 4835.2 | 1520.6 | 23.5 | 20.7 | −0.022 |
| Machias, ultrasonic | 101 | 1433.1 | 4488.5 | 4690.5 | 1433.6 | 24.5 | 21.0 | −0.024 |
| Maine Maritime Museum, Bath | 91 | 7.0 | 32.8 | 33.4 | 21.8 | 9.3 | 14.7 | 0.897 |
| Port Clyde, St. George | 191 | 2.1 | 9.4 | 9.6 | 6.5 | 3.2 | 3.6 | 0.996 |
| Rockland Public Landing, Rockland | 9 | 45.7 | 79.1 | 87.4 | 45.7 | 7.1 | 2.2 | 0.673 |
| Stonington Harbor | 48 | −74.9 | 4.8 | 75.1 | 74.9 | −75.8 | 3.4 | 0.999 |
| Town Pier, Jonesport | 80 | −54.3 | 25.7 | 60.0 | 56.3 | −47.3 | 9.4 | 0.977 |
| Verona Bridge, Bucksport | 46 | 7254.0 | 6242.5 | 9525.8 | 7254.0 | 10708.8 | 6357.1 | −0.010 |

<!-- /tidemark-statistics-targets -->

### Passes Far Above the Water

The bias and the median part by meters at four gauges because the passes along one or two of SWOT's tracks over each read far above the water. At Camp Ellis, every one of the 37 passes with the pass number 35 sits between 237 and 255 m above the gauge's level, which carries the bias there to tens of meters while the median, which those passes barely move, stays within centimeters of the other anchors'. The 9 passes with the pass number 7 sit between 153 and 166 m above the level at each of the two Machias gauges in the same way. At Bucksport, the 26 passes with the pass numbers 242 and 313 sit between 98 and 173 m above the gauge's level and outnumber the rest, so the median itself lands about 107 m above it.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^padmanabhan2008]: Padmanabhan et al. 2008. "An Improved Photometric Calibration of the Sloan Digital Sky Survey Imaging Data." *The Astrophysical Journal* 674(2): 1217–1233. <https://doi.org/10.1086/524677>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>
