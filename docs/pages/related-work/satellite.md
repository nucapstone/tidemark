# The Satellite’s Reading

The height a satellite pass reports carries errors from the spacecraft itself, which shape every reading across the swath before a gauge comes into view.

A pass reaches the same stretch of coast on a fixed schedule, since SWOT flies a repeat orbit that retraces one path every 21 days, and its swaths overlap enough that most places are measured about every 11 days on average, as the [mission overview](https://swot.jpl.nasa.gov/mission/overview/) sets out.

Over Bass Strait, the correction SWOT's product supplies for its tilt across the **swath** (*the strip of sea the radar maps on either side of the satellite's path*) reached **53 mm per kilometer**, more than 3 m across 60 km. With it applied, the mission's own Level 2 heights, in their reprocessed version, differed from nine GNSS buoys by a mean of −10.3 mm and a standard deviation of **33.3 mm** across single daily passes[^hay2025].

## The Error Itself

Imperfect knowledge of the satellite's roll to one side, of the radar's phase and timing, or of its mast's length becomes a height error with a known shape, meaning an offset for each half of the swath, a tilt, and a shallow curve[^dibarboure2022], so that at a distance $x$ across the swath, the error reads $a + b\,x + c\,x^2$, with $a$ taking one value for each half. In flight, the tilt dominated, at about **60 cm** in its slow changes over the 120-day period of the Sun's angle to the orbit and about 15 cm at the period of one orbit, and the errors mattered only for patterns longer than about 1,000 km along the track[^ubelmann2024]. We read that as the gauges on one pass sharing most of whatever error is left.

The drawing below cuts the satellite and the swaths it images the sea in out of the coast on [The Four Error Sources](errors.md), and `mise draw` writes it from the module that draws it.

![The satellite and the swaths it images the sea in at full strength, with the rest of the coast faded.](../figures/error_satellite.svg)

## Its Measured Size

The in-flight figures come from comparing SWOT's heights across the swath with each other and with the satellite's nadir altimeter (*a conventional radar looking straight down*), a test that cannot detect an error both instruments share, such as one in the orbit[^ubelmann2024]. The Bass Strait buoys give an absolute check, because they observe the sea surface in the satellite's own reference frame, and against them, the earlier product version had a mean of −102.2 mm and a standard deviation of 58.7 mm[^hay2025]. None of the SWOT studies estimates a change in its heights over the years. Comparisons with the tide gauge network have exposed instrument problems in past altimeter series, a drifting water vapor radiometer among them[^ray2023].

## Workarounds in the Studies

The correction is fitted at **crossovers**, the regions where a northbound and a southbound pass overlap, where the difference between the two cancels the slow part of the ocean and leaves the tilt and the curve to be estimated:

- In simulations before launch, that fit left 1.5 to 2.2 cm over the ocean, with the hard part being to tell the error from a real slope of the sea surface[^dibarboure2022].
- The Level 2 product from [PO.DAAC](https://podaac.jpl.nasa.gov/) carries the correction as a separate field, which two of the teams added to the heights themselves[^hay2025][^gomezenri2026].
- AVISO's Level 3 product instead applies a research correction, which left less variability than the Level 2 one in flight[^ubelmann2024].
- Near the coast, a weather model's correction for the **wet troposphere** (*water vapor in the lower atmosphere, which delays the radar pulse*) matched the onboard radiometer's accuracy and kept many more valid cells, because land in the radiometer's view contaminates its reading[^gomezenri2026].

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>
