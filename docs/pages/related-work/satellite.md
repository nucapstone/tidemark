# The Satellite’s Reading

The height a satellite pass reports carries errors from the spacecraft itself, which shape every reading across the swath before a gauge comes into view.

A pass reaches the same stretch of coast on a fixed schedule, since SWOT flies a repeat orbit that retraces one path every 21 days, and its swaths overlap enough that most places are measured about every 11 days on average, as the [mission overview](https://swot.jpl.nasa.gov/mission/overview/) sets out. For its first three months, SWOT instead repeated a one-day orbit, and over the Severn Estuary, where two swaths cross, those daily passes gave as many matches as about three years of the 21-day orbit would, or about 5.6 years where no swaths cross[^lichtman2025].

Over Bass Strait, the correction SWOT's product supplies for its tilt across the **swath** (*the strip of sea the radar maps on either side of the satellite's path*) reached **53 mm per kilometer**, more than 3 m across 60 km. With it applied, the mission's own Level 2 heights, in their reprocessed version, differed from nine GNSS buoys by a mean of −10.3 mm and a standard deviation of **33.3 mm** across single daily passes[^hay2025].

## The Error Itself

Imperfect knowledge of the satellite's roll to one side, of the radar's phase and timing, or of its mast's length becomes a height error with a known shape, meaning an offset for each half of the swath, a tilt, and a shallow curve[^dibarboure2022], so that at a distance $x$ across the swath, the error reads $a + b\,x + c\,x^2$, with $a$ taking one value for each half. In flight, the tilt dominated, at about **60 cm** in its slow changes over the 120-day period of the Sun's angle to the orbit and about 15 cm at the period of one orbit, and the errors mattered only for patterns longer than about 1,000 km along the track[^ubelmann2024]. We read that as the gauges on one pass sharing most of whatever error is left.

Some of these errors change slowly rather than from pass to pass. The mast's length changes as it expands and contracts with heat, and a varying vertical velocity of the spacecraft can leave a slowly changing height error of up to **2.5 cm**, which the crossover correction could remove in part. As the Severn team read the mission's release notes, slow variations of about 1 cm were not yet corrected, and a further calibration of about 1 cm was due in later releases[^lichtman2025]. Near the coast, the satellite's reading degrades for reasons of its own, since land inside the radar's footprint contaminates the returned signal, the dry troposphere correction degrades toward the shore, and the wet troposphere correction varies strongly there[^lichtman2025].

The drawing below cuts the satellite and the swaths it images the sea in out of the coast on [The Four Error Sources](errors.md), and `mise draw` writes it from the module that draws it.

![The satellite and the swaths it images the sea in at full strength, with the rest of the coast faded.](../figures/error_satellite.svg)

## Its Measured Size

The in-flight figures come from comparing SWOT's heights across the swath with each other and with the satellite's nadir altimeter (*a conventional radar looking straight down*), a test that cannot detect an error both instruments share, such as one in the orbit[^ubelmann2024]. The Bass Strait buoys give an absolute check, because they observe the sea surface in the satellite's own reference frame, and against them, the earlier product version had a mean of −102.2 mm and a standard deviation of 58.7 mm[^hay2025]. Over eight months of SWOT's data, three of the terms fitted to that error followed the 120-day cycle of the Sun's angle to the orbit, though not exactly from one cycle to the next, and the low level of the error at short wavelengths suggested to the authors a highly stable instrument. The bias between the swath and the nadir altimeter shrank slightly from the sixth cycle, which they could not yet explain, and they left the seasonal behavior of the calibration over inland water to studies with several years of data[^ubelmann2024]. Over more than a year, the tilt the crossover correction removes averaged near zero with no apparent trend, though it reached a couple of meters at the swath's edge at some angles of the Sun, the radar's clock drifted by a negligible −0.007 parts per million a year, and the remaining phase error stayed stable from month to month and year to year, varying by less than **1 mm** across the Sun's angles. That correction also sets KaRIn's overall bias to agree with the satellite's nadir altimeter, so the absolute level of SWOT's heights follows that altimeter and the orbit[^chen2026]. None of the SWOT studies checks that level against an independent reference over the years. Comparisons with the tide gauge network have exposed instrument problems in past altimeter series, a drifting water vapor radiometer among them[^ray2023].

Around the Severn Estuary, SWOT matched the gauges about as closely as CryoSat-2, an older radar altimeter built to measure ice that also measures water. CryoSat-2's heights from 2012 to 2023 differed from the gauges by a root mean square of **0.165 m**, whereas SWOT's matches on the rising tide over its first three months, with outliers removed, differed by 0.128 m. The authors judged SWOT of similar quality rather than better[^lichtman2025], and the two comparisons covered different years and gauges.

Both Severn studies read the daily passes of SWOT's first months. Over the 21-day orbit that followed, about 40 cycles from August 2023 to December 2025, the mission's Level 2 KaRIn Low Rate Expert product, Version D, whose Expert and Unsmoothed files *Tidemark* fetches, differed from 12 NOAA gauges from Rhode Island to Florida's Gulf coast by a root mean square of **0.295 m** across every pass, with a correlation of 0.998. Station by station, the figure ran from 0.146 m at Lewes to 0.459 m at Mayport. It sits well above the Severn figures partly because that team compared each gauge with the single nearest valid pixel, 1 to 47 km away, and corrected no station for an offset of its own, so each station's constant difference stays inside the figure[^fan2026].

A second study of the same estuary checked SWOT's finer products against airborne **LiDAR** (*a laser scanner flown over the water, which maps the surface at about 0.5 m*), which the channel's sediment-laden water reflects where clearer water would absorb the pulses. Those products, the pixel cloud and the raster, come from the mission's high rate stream built for inland water rather than the low rate ocean product *Tidemark* reads, so their figures describe what SWOT resolves at fine scales rather than the heights this project compares. The team moved the LiDAR and gauge heights onto the EGM2008 geoid to line them up with SWOT's. The error shrank as the pixels were averaged, from a standard deviation of 37 cm in the pixel cloud, whose points are 10 to 60 m across and reported above the ellipsoid, to 14 cm on the product's 100 m raster and **9 cm** over areas of 1 km², which meets the mission's requirement of 10 cm at that scale. The authors add that SWOT kept that accuracy within 1 to 2 km of an irregular coastline, where land contaminates a conventional altimeter within 1 to 5 km, although they compared no conventional altimeter themselves[^rong2026].

| **Product** | **Grid** | **Against LiDAR** |
|---|---|---|
| Pixel cloud (*PIXC*) | *About 10 to 60 m, heights above the ellipsoid* | Root mean square of 0.40 m and a standard deviation of 0.37 m, with a bias of 0.14 m that falls to 0.08 m across the 82.6 percent of pairs within 0.5 m |
| Raster | *100 m* | Root mean square of 0.17 m and a slope of 1.01, with 98 percent of differences within 0.35 m |
| Raster, averaged | *1 km²* | Standard deviation within 0.09 m |

Most of those heights carried a good quality flag, since 74 percent of the raster cells and about 90 percent of the pixels were rated nominal, and changing which flags were kept barely changed the result there[^rong2026].

## The Total Water Level

AVISO's Level 3 product reports a **sea surface height anomaly**, meaning the height left once the ocean tide, the mean sea surface, and the sea's response to air pressure and wind have been removed, whereas a gauge records all three. The product carries each of those as a variable of its own, and since by convention a correction is applied by subtracting it and removed by adding it, the Severn team added the three back[^lichtman2025]:

```text
Total Water Level = Sea Surface Height Anomaly
                  + Ocean Tide
                  + Mean Sea Surface
                  + Dynamic Atmospheric Correction
```

The corrections that concern the radar pulse or the solid Earth, rather than the water a gauge sees, stay applied, and the Level 3 product draws each from the source below[^lichtman2025].

| **Correction** | **What It Removes** | **Source in Level 3** |
|---|---|---|
| Dry and wet troposphere | *The delay that air and water vapor add to the radar pulse* | The European Centre for Medium-Range Weather Forecasts model |
| Ionosphere | *The delay the charged upper atmosphere adds* | The Global Ionospheric Map |
| Sea state bias | *The bias that the troughs of waves add to the measured range* | An empirical correction proportional to the wave height SWOT itself measures |
| Solid Earth tide | *The rise and fall of the ground itself under the pull of the Sun and the Moon* | The Earth's elastic response to the tidal potential |
| Pole tide | *The slow distortion of the crust as the Earth's rotation axis moves* | The mean location of the pole |
| Crossover correction | *The systematic differences between northbound and southbound passes* | The crossover fit described above |

Keeping the tide and the atmosphere's effect in the heights was deliberate, since the global tide models are inaccurate in the estuary and the gauges record the local pressure and wind as well. The geocentric ocean tide correction stayed off because it describes the seabed sinking under the tide's weight rather than the water, and the internal tide correction was dropped as irrelevant there. Every height was then moved onto the EGM2008 geoid with GeographicLib to sit beside the gauges[^lichtman2025]. The second Severn study rebuilt the total water level with the same four terms from AVISO's Level 3 Unsmoothed product at 250 m, the one it compared with the gauges, and could apply no quality flags either, since fill values near the coast had already excluded some of the pairs[^rong2026]. The first study's inputs are published:

- SWOT's Level 3 LR Expert product at 2 km, version 2.0.1, [from AVISO](https://doi.org/10.24400/527896/A01-2023.018)
- Gauge readings every 10 or 15 minutes from the [Environment Agency's flood-monitoring API](https://environment.data.gov.uk/flood-monitoring/doc/reference) and the [Channel Coastal Observatory's API](https://coastalmonitoring.org/ccoresources/api/)
- CryoSat-2's 1 Hz Geophysical Ocean Product [from ESA](https://earth.esa.int/eogateway/catalog/cryosat-products)
- The [FES2022 tide model](https://doi.org/10.24400/527896/A01-2024.004), used only as a visual check on the tide SWOT images
- The team's MATLAB analysis, [published on Zenodo](https://doi.org/10.5281/zenodo.13969266)

## Workarounds in the Studies

The correction is fitted at **crossovers**, the regions where a northbound and a southbound pass overlap, where the difference between the two cancels the slow part of the ocean and leaves the tilt and the curve to be estimated:

- In simulations before launch, that fit left 1.5 to 2.2 cm over the ocean, with the hard part being to tell the error from a real slope of the sea surface[^dibarboure2022].
- The Level 2 product from [PO.DAAC](https://podaac.jpl.nasa.gov/) carries the correction as a separate field, which three of the teams added to the heights themselves[^hay2025][^gomezenri2026][^fan2026].
- AVISO's Level 3 product instead applies a research correction, which left less variability than the Level 2 one in flight[^ubelmann2024].
- The East Coast team kept only the pixels that passed the Level 2 product's quality flags, whereas the Severn team applied none of the Level 3 product's flags, which are tuned for the open ocean and would remove most points near the coast, and pointed to the [Level 3 handbook](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/handbook_duacs_SWOT_L3.pdf) and the product's release notes for each version's corrections and known problems. Version 2.0.1 lost data over the estuary on 78 of 97 daily passes to a processing fault, leaving about 75 percent fewer points at Newport and Avonmouth than version 0.3[^lichtman2025].
- Version C of the pixel cloud and the raster interpolates the geoid with an offset of half an arcminute, which shifted heights by typically less than 5 cm over the Severn, and the authors expected those products' Version D, in production from April 2025, to reduce the errors by an amount they could not yet measure. They do not say whether the Level 3 heights behind their gauge comparison carry the same offset[^rong2026].
- Near the coast, a weather model's correction for the **wet troposphere** (*water vapor in the lower atmosphere, which delays the radar pulse*) matched the onboard radiometer's accuracy and kept many more valid cells, because land in the radiometer's view contaminates its reading[^gomezenri2026].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^ubelmann2024]: Ubelmann et al. 2024. "Data-Driven Calibration of SWOT's Systematic Errors: First In-Flight Assessment." *Remote Sensing* 16(19): 3558. <https://doi.org/10.3390/rs16193558>

[^chen2026]: Chen et al. 2026. "Static Calibration of the KaRIn Radar for the SWOT Mission." *IEEE Transactions on Geoscience and Remote Sensing* 64: 5209715. <https://doi.org/10.1109/TGRS.2026.3698772>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>
