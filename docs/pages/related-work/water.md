# The Moving Water

The fourth of the four, meaning everything the water itself does between the moment each instrument reads it.

[The Four Error Sources](errors.md) sets the four sources side by side. This page takes one of them in full.

In the Severn Estuary, the tidal range grows by more than **1.5 m** between the gauges at Hinkley Point and Avonmouth[^lichtman2025], and the tide moved the water level by up to 60 cm within the 20 minutes an airborne laser survey took to cover what SWOT collects in 21 seconds[^rong2026].

## The Error Itself

The satellite and the gauge never measure the same water at the same instant. An altimeter cannot measure right at the coast, whereas a gauge often sits in a harbor or a river mouth[^lichtman2025], so sloping water separates the two. At Mayport in Florida, the nearest valid pixel lay only 1.06 km from a gauge in the lower estuary of the St. Johns River, yet the two differed by a root mean square of 0.459 m[^fan2026].

Waves affect the radar and the gauge in different ways. The troughs of waves bias the radar's measured range, which the **sea state bias** correction removes[^lichtman2025]. SWOT's sampling can also cross a train of waves, which left bands of difference from the laser survey of up to ±2 m at single pixels, whereas the standard deviation fell from 37 cm at pixels to 9 cm over areas of 1 km²[^rong2026]. At a gauge itself, breaking waves can raise the water, as at the atoll of Minamitorishima, where a gauge behind a reef saw wave setup at the meter level and was later moved[^ray2023]. None of the studies measures how waves beneath a downward-looking ultrasonic or radar gauge change its reading.

The drawing below cuts the stretch of water between the swath and the pier out of the coast on [The Four Error Sources](errors.md), and `mise figures` writes it from the module that draws it.

![A detail cut from the coast on the previous page, showing the stretch of water between the swath and the pier at full strength with the rest faded.](../figures/error_water.svg)

## Its Measured Size

The Severn team plotted the difference between SWOT and each gauge against the water level, a diagram long used to check one gauge against another. A slope in it showed a difference growing with the tide, which they traced to the distance between each gauge and the pixels, and a loop showed the rising and the falling tide disagreeing[^lichtman2025].

Other teams removed the tide from both records and tested how far from a gauge to take the satellite's points. Radii from 0.25 to 100 km around gauges in the Baltic, the North Sea, and the Gulf of Mexico gave the smallest differences between 40 and 60 km[^vegagimenez2025], whereas narrowing from 100 to 25 km lowered the spread by 22 and 13 percent on two tracks at Barcelona, where long-lived eddies far from the gauge had raised it[^gomezenri2026].

## Workarounds in the Studies

The workarounds bring the two readings closer in time and in place before any height is compared:

- Each gauge is read at the instant of the pass, by interpolating a two-hour window of its readings in the Severn, and between the two 6-minute readings on either side along the US East Coast[^lichtman2025][^fan2026].
- Both Severn teams took the median of the pixels close to the gauge, within 6 km and 3 km, and the median outperformed every extrapolation the first team tried[^lichtman2025][^rong2026].
- Keeping only the rising tide and correcting that slope brought the individual Severn gauges to a root mean square between 0.059 and 0.150 m from SWOT[^lichtman2025].
- With older altimeters, keeping the 20 percent of points within 300 km that followed the gauge's record most closely made land-motion trends 15 percent more accurate than averaging all points within 250 km[^oelsmann2021].

A physical basis for the moving water has entered these designs through models, within limits. The method that found the Rodrigues step removes one model of the sea's response to wind and air pressure from both records, evaluated for the gauge at its exact position[^ray2023], yet in Bass Strait the global tide models missed the buoys' tide by a standard deviation of 59 to 76 mm, more toward the coast[^hay2025].

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^oelsmann2021]: Oelsmann et al. 2021. "The Zone of Influence: Matching Sea Level Variability From Coastal Altimetry and Tide Gauges for Vertical Land Motion Estimation." *Ocean Science* 17(1): 35–57. <https://doi.org/10.5194/os-17-35-2021>
