# The Gauge’s Reading

The first of the four places an error enters, meaning what a tide gauge itself gets wrong before anything is compared against it.

[The Four Error Sources](errors.md) sets the four sources side by side. This page takes one of them in full.

Around the Severn Estuary in the United Kingdom, the Level 3 heights that [AVISO](https://www.aviso.altimetry.fr/) builds from SWOT's own differed from a network of water level gauges by a root mean square (*the typical size of the gap between two records*) of **0.137 m** across every gauge compared, and by **0.102 m** once the network's low-cost gauges were left out[^lichtman2025].

## The Error Itself

A gauge's reading scatters around the true water level from one sample to the next, and it may also shift with the conditions around the sensor, which matters more, since such an error repeats rather than averaging away. Maine's low-cost gauges are ultrasonic and radar sensors that report the distance down to the water[^baranes2026], as [the station catalog](../sources/coverage.md#reading-the-sensor-type) records gauge by gauge, and the open question for them is whether the temperature or the humidity of the air beneath a sensor moves that distance. The Severn study's low-cost gauges instead read the water level from navigation-satellite signals reflected off the surface[^lichtman2025], so the size of their scatter does not carry over.

The drawing below cuts the gauge and the cone it reads down through out of the coast on [The Four Error Sources](errors.md), and `mise figures` writes it from the module that draws it.

![A detail cut from the coast on the previous page, showing the gauge and the cone it reads down through at full strength with the rest faded.](../figures/error_gauge.svg)

## Its Measured Size

Every approach in the studies needs a second record of the same water. In Bass Strait, Australia, pairs of GNSS buoys (*floats that fix the sea surface's height from navigation satellites*) moored less than 400 m apart differed by a standard deviation of **6.5 mm**[^hay2025]. Along the coast of East Asia, triple collocation, which solves for the random error of each of three independent records without taking any as the truth, gave hourly tide gauges an error variance of 0.005 m² beside 0.010 m² for SWOT[^zhu2025].

Temperature appears once, as *"unresolved temperature related effects within the tide gauge"* among the possible causes of a **27 mm** residual between an acoustic tide gauge in Bass Strait and a mooring offshore[^watson2011]. None of the studies measures what temperature or humidity does to an ultrasonic or a radar gauge, and the published account of Maine's network reports no accuracy figure for its sensors[^baranes2026].

## Workarounds in the Studies

Most teams carry the gauge's noise inside the comparison rather than correcting it:

- The Severn team reported its result with and without the noisier gauges[^lichtman2025].
- The Bass Strait comparison entered that 27 mm residual into its error budget as the gauge's precision[^watson2011].
- A second Severn study treated its gauges as error free, which assigns its whole **13 cm** standard deviation to SWOT[^rong2026].
- Maine's network allows the side-by-side test, since an ultrasonic and a radar gauge were installed together at Machias[^baranes2026], which [the station catalog](../sources/coverage.md#the-machias-pair) carries as two datasets.

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^zhu2025]: Zhu et al. 2025. "Validation of Sea Level Anomalies From the SWOT Altimetry Mission Around the Coastal Regions of East Asia and the US West Coast." *Water* 17(21): 3066. <https://doi.org/10.3390/w17213066>

[^watson2011]: Watson et al. 2011. "Absolute Calibration in Bass Strait, Australia: TOPEX, Jason-1 and OSTM/Jason-2." *Marine Geodesy* 34(3–4): 242–260. <https://doi.org/10.1080/01490419.2011.584834>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
