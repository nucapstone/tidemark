# The Sensor’s Height

The third of the four, and the one this project exists to recover, meaning the elevation a sensor was installed at.

[The Four Error Sources](errors.md) sets the four sources side by side. This page takes one of them in full.

At Rodrigues in the Indian Ocean, two calibration cables switched during a site visit in October 2013 made a radar gauge report the sea **43 mm** too high, and the cause came to light only after a comparison with satellite altimetry found a step of 32 ± 6 mm in the record[^ray2023].

## The Error Itself

Every height a gauge yields rests on [one surveyed number](../background/network.md), the elevation of its sensor above a **datum** (*the reference level that heights are measured from*). An error in that number is the same at every reading, so a gauge installed wrong is wrong constantly, and nothing in its own record reveals it. Against a satellite, it appears as a fixed offset at that gauge[^lichtman2025]. The studies read such an offset as a change in a number a survey has already fixed, whereas *Tidemark* sets out to estimate the number itself, which [The Four Error Sources](errors.md#taking-the-sources-together) records as the question the published work leaves open.

Other constant errors look the same, as 12 NOAA gauges along the US East Coast show. Once moved onto SWOT's reference with [VDatum](https://vdatum.noaa.gov/) and its companion tools, each kept a mean difference of its own (*gauge minus SWOT*), from −0.371 m at Mayport to +0.252 m at Lake Worth Pier, which the authors put down to land in the radar's view, to the datum conversion, and to pixels as far as 50 km from the gauge[^fan2026].

The drawing below cuts the dashed height the sensor was installed at out of the coast on [The Four Error Sources](errors.md), and `mise figures` writes it from the module that draws it.

![A detail cut from the coast on the previous page, showing the dashed height the sensor was installed at at full strength with the rest faded.](../figures/error_height.svg)

## Its Measured Size

The Rodrigues step came from a method applied at ten gauges, which forms the satellite-minus-gauge series, removes the seasonal cycle, and fits the step and a linear trend together by least squares. The steps ran from 12 to 104 mm in one altimetry product and from 5 to 103 mm in the other. Altimetry alone cannot tell a lost reference level from sudden land movement, so each step was checked against nearby geodetic stations, which record land motion, and against maintenance records. A step of 1 to 2 cm is also detectable only where the satellite and the gauge record the same ocean signal, which is likeliest at small islands in the open ocean[^ray2023].

## Workarounds in the Studies

The studies either send someone back to the site or keep the offset inside the analysis:

- A step found from orbit leads back to the station's records and equipment, where the Rodrigues fault was found and corrected, and an adjustment those records cannot explain stays out of the gauge archives[^ray2023].
- The Burnie gauge in Bass Strait is tied to benchmarks by regular **leveling** (*surveying a gauge's height against marks on land*), which was repeated after tug boats struck the gauge in January and July 2007[^watson2011].
- A Bayesian model of 36 gauges from the northeast coast of North America treats each gauge's datum offset as an unknown. On synthetic data, fixing the model's parameters made its 95 percent intervals hold the true values 77.1 percent of the time, against 95.6 percent with them free, and the datum parameters accounted for most of the loss[^piecuch2017].

However the offset is handled, it limits the error budget. At Bass Strait, the standard error of each altimeter's mean bias came to 2 to 4 mm, whereas the realistic total was 16 to 20 mm, dominated by errors in the reference's own datum, which do not average away[^watson2011].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^watson2011]: Watson et al. 2011. "Absolute Calibration in Bass Strait, Australia: TOPEX, Jason-1 and OSTM/Jason-2." *Marine Geodesy* 34(3–4): 242–260. <https://doi.org/10.1080/01490419.2011.584834>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^piecuch2017]: Piecuch et al. 2017. "Comparison of Full and Empirical Bayes Approaches for Inferring Sea-Level Changes From Tide-Gauge Data." *Journal of Geophysical Research: Oceans* 122(3): 2243–2258. <https://doi.org/10.1002/2016JC012506>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>
