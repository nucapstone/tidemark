# From Samples to One Height

A SWOT pass measures many heights around a gauge, some over open water, some over land or a pier, and some the product flags as suspect, whereas the comparison with the gauge needs one height for each pass beside how far that height can be trusted. Averaging more samples narrows only the random part of a pass's error, since most of that error varies slowly over long distances[^hay2025], so a pass resting on two samples and a pass resting on forty are different observations, and the heights table carries the count and the spread of each beside its height. This page sets out how ***Tidemark*** chooses the samples around each gauge, rebuilds a height from each, moves those heights onto NAVD 88, reduces each pass to one height, and states its uncertainty.

[`tidemark run`](../reproduce/commands.md#tidemark-run) computes the `coasts` table, the `heights` table, and the `selection` table from [the samples table](../data/swot.md#the-samples-table), which it first brings up to date with the passes [`mise run data:fetch:swot l2 l3`](../reproduce/tasks.md#data) keeps, beside the coastline, the geoid grid, and the GNSS rates that [`mise run data:fetch:coast`](../reproduce/tasks.md#data), [`mise run data:fetch:geoid`](../reproduce/tasks.md#data), and [`mise run data:fetch:gnss`](../reproduce/tasks.md#data) write, and each setting named below is a flag of `tidemark run` and a key of the `[tool.tidemark]` table, as [Every Setting Declared Once](graph.md#every-setting-declared-once) sets out.

## Choosing a Level

Each pass at each gauge takes its height from AVISO's [Level 3 Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003) product[^aviso2024] wherever its samples within the search radius keep at least `min-samples` usable samples, five by default, and otherwise from PO.DAAC's Level 2 Unsmoothed file[^swot2025] where those keep as many, as [Level 3's Differences](../data/swot.md#level-3-s-differences) explains. A pass whose two levels both fall short gives no height, and each row of the table names the level it was read from in its `product` column. A Level 3 pass up to cycle 32, pass 223 rests on Version C of the Level 2 processing, whereas every Level 2 pass the fallback reads is Version D. One sample carries no spread and two or three carry an unstable one, so five is the fewest a pass keeps.

## Rebuilding a Height

Both levels give a sea surface height above the ellipsoid, with the ocean tide and the effect of air pressure and wind left in, since a gauge records the water level with both included. Both take out the tides that move the ground beneath a gauge rather than the water against it, meaning the solid Earth tide, the pole tide, and the load tide, the last the crust's give under the ocean tide's weight, since the gauge rises and falls with the ground and records none of them. On the passes we fetched, the load tide within the default 5 km of a gauge came to a median of 8 mm either way and reached 35 mm.

- **A Level 2 height** *adds the crossover correction to `ssh_karin_2` and takes out the solid Earth tide, the pole tide, and the load tide, `load_tide_fes`. JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (JPL D-56407) computes the crossover correction without applying it, and leaves the three tides in the height, taking them out only from the anomaly, where over land it keeps only the load tide in the ocean tide it removes (§4.1.3).*
- **A Level 3 height** *adds back to `ssha_unfiltered` the mean sea surface, the ocean tide, the correction for air pressure and wind, and the internal tide, the terms the [DUACS Level 3 handbook](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/handbook_duacs_SWOT_L3.pdf) names as removed (§6.1). Rong and colleagues rebuilt the total water level from this product by adding back the first three[^rong2026], and the internal tide joins them here since a gauge records the water's rise and fall with it. The load tide then comes out, since the file's `ocean_tide` holds the ocean tide and its load tide summed and only AVISO's Technical file separates the two, so each sample takes the median `load_tide_fes` of the Level 2 Expert samples of its pass within the radius, which JPL computes from the same FES2022 model. Across those Expert samples the load tide varied by a median of 1.3 mm and at most 5.1 mm, and a Level 3 pass the Level 2 fetch never kept has no height. The file names no ellipsoid for the sum, and its mean sea surface is CNES_CLS 2025, which AVISO publishes above WGS 84, so the heights table reads the sum as a height above WGS 84*

No Level 3 file carries either solid tide to add back, so the Level 2 height takes both out and holds the terms the Level 3 height holds. Both heights then take out the permanent tide, which puts them on the tide-free system of the gauge survey. These corrections hold under the default `height` of `h-s`, whereas `ssh-karin` or `ssh-karin-2` reads the Level 2 variable as the product gives it, with the solid Earth, pole, and load tides left in and on the mean tide system, while a Level 3 height is rebuilt under every setting. Each term below separates a SWOT height from the gauge's reading, beside whether the gauge reads it and what $h_S$, the height a pass reduces to, does with it.

<!-- tidemark-corrections -->

| **Term** | **In a Gauge Reading** | **In $h_S$** | **Reason** |
|---|---|---|---|
| Crossover correction | No | Applies | The roll and phase errors the crossover calibration estimates tilt the measured surface without moving the water, so Level 2 adds `height_cor_xover` as its `comment` attribute directs, Level 3 keeps the `calibration` its anomaly carries, and [The Last Correction](../findings/offsets.md#the-last-correction) draws the spread with each left out |
| Dynamic atmospheric correction | Yes | Keeps | Air pressure and wind raise and lower the sea itself, so the gauge reads their effect, which `ssh_karin_2` keeps and Level 3 adds back as `dac`, as Rong and colleagues did to rebuild the total water level[^rong2026] |
| Internal tide | Yes | Keeps | The internal tide raises and lowers the surface above waves running along the layers of the water beneath it, so the gauge reads it, and JPL D-56407 takes `internal_tide_hret` out of the anomaly alone, whereas Level 3 adds `internal_tide` back as the handbook sets out (§6.1) |
| Load tide | No | Backs out | The weight of the ocean tide bends the crust, which carries the gauge with it, so the gauge reads none of it, and both `ocean_tide_fes` and Level 3's `ocean_tide` hold its short-period part, so both levels take out `load_tide_fes` |
| Long-period equilibrium tide | Yes | Keeps | The fortnightly and longer tides raise and lower the water as the short-period tide does, so the gauge reads them, and `ssh_karin_2` keeps them, whereas Level 3 adds them back within `ocean_tide` |
| Long-period nonequilibrium tide | Yes | Keeps | The sea's departure from the long-period equilibrium tide moves the water as well, so the gauge reads it, and `ssh_karin_2` keeps it, whereas Level 3 adds it back within `ocean_tide` |
| Mean sea surface | Yes | Keeps | The gauge reads the whole water level, its mean included, so Level 3 adds `mss` back to the anomaly, whereas `ssh_karin_2` is already a height above the ellipsoid |
| Permanent tide | No, since its datum is tide-free | Backs out | The product's `solid_earth_tide` leaves out the constant part of the body tide, putting each height on the mean tide system, whereas the NAD83(2011) heights GEOID18 is fit to are tide-free, so each sample takes out the permanent displacement of the crust at its latitude that equation 7.14a of the [IERS Conventions (2010)](https://www.iers.org/IERS/EN/Publications/TechnicalNotes/tn36.html) gives, as Hay and colleagues put the permanent tide back into their buoys' heights to compare them with SWOT's[^hay2025] |
| Pole tide | Its ocean part | Backs out | `pole_tide` sums the solid Earth, ocean, and load pole tides, so taking it out removes the ocean part the gauge reads as well, whereas Ray and colleagues took the ocean pole tide out of each gauge series, a change at periods of 12 and 14 months[^ray2023] that a median over several years of passes averages out |
| Short-period ocean tide | Yes | Keeps | The tide raises and lowers the water against the gauge's sensor, so the gauge reads it in full, and `ssh_karin_2` keeps it, whereas Level 3 adds `ocean_tide` back to the anomaly, and [Against the FES Tide](../findings/tides.md#against-the-fes-tide) sets it against each gauge's fitted tide |
| Solid Earth tide | No | Backs out | The body tide moves the ground and the gauge together, so the gauge reads none of it, and the Level 3 anomaly already leaves it out |
| Wet troposphere | No | Substitutes | Near the coast, land in the radiometer's view spoils its reading of the water vapor that delays the radar, where a weather model's correction kept more valid measurements with the same accuracy against gauges[^gomezenri2026], so $h_S$ reads `ssh_karin_2`, and the `height` setting reads either product height as it stands in its place |

<!-- /tidemark-corrections -->

## Selecting the Samples

A sample counts toward a pass's height where it sits within `radius-m` of the gauge, 5 km by default, measured on the sphere the fetch measures its reach on, and where it meets every condition below that its level carries a column for:

- **Quality** *reads the band of the height a Level 2 sample carries, keeping the band `quality-flag` names and every band ranked above it, from good down to bad, whereas a Level 3 sample counts as good at a `quality_flag` of good or eclipse, the two values the handbook recommends keeping (§2.5)*
- **The coast** *reads each sample's `coastline_distance`, its distance on the sphere to the nearest point of the OpenStreetMap coastline[^osm2026], the line between the sea and the land at mean high water springs, negative on the land side, which holds any river upstream of where the coastline crosses its mouth, and positive at sea. A `min-coast-distance-m` of zero therefore keeps every sample, and one above zero keeps the samples at least that far out to sea, so its default of 1 leaves out every sample on the land side*
- **The surface** *reads a Level 2 sample's surface type, from a map built from MODIS and GlobCover, keeping the types `surfaces` names, open ocean and continental water by default*

Level 3 carries no surface type, since the editing that set its `quality_flag` already read it (§2.5), so that condition keeps every Level 3 sample. The coast condition reads both levels alike, from the source AVISO builds the Level 3 land-sea mask from (§4.6.1.3), so a sweep of `min-coast-distance-m` reads one definition at both levels, and its default of 1 leaves out the Level 3 samples on the land side as well. The `selection` table reports, for every gauge and each level holding a sample within the radius, the passes and the samples there, the share of them each condition removes, and the passes left with enough usable samples beside those the heights table reads from that level.

<!-- tidemark-offer -->

The coastline this page reads is a derivative database under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), and [`tidemark fetch coast`](/reproduce/commands.md#tidemark-fetch-coast) makes a free copy of the cut.

<!-- /tidemark-offer -->

### Two Coastlines Compared

The `coasts` table compares, at every gauge holding a Level 2 Unsmoothed sample within the radius, each sample's `coastline_distance` with the `distance_to_coast` the Level 2 file gives it, which the Expert file measures for the 2 km pixel holding the sample and signs negative on the land side, although JPL D-56407 describes it as zero over land (§4.1.5). Each row carries the median of the first less the second, the 90th percentile of that difference's absolute value, which reads a difference of either sign alike, and the share of the samples the two place on opposite sides of the coast, so a reader sees where the two coastlines disagree before the selection reads either.

## Reaching NAVD 88

Every gauge series reads on NAVD 88, Bar Harbor's and Camp Ellis's through the [offset](../data/stations.md#the-navd-88-offset) the station catalog measures for each, so on the `reference` setting's default of `navd88` each height moves onto that datum through the steps Fan and colleagues took the other way, moving their East Coast gauges from NAVD 88 into ITRF2014, the realization this conversion reads SWOT's heights in, since the product description names none[^fan2026]. Each sample's height above WGS 84 is read as its height in ITRF2014, whose GRS80 ellipsoid sits within 0.1 mm of WGS 84 along the Maine coast, and moved to NAD83(2011) through the time-dependent transformation NGS publishes in the [EPSG registry](https://epsg.org/), at the sample's own position and instant, and the [GEOID18](https://geodesy.noaa.gov/GEOID/GEOID18/) geoid height at that position[^ngs2019] is then subtracted. Both steps run before the pass reduces, since both change across a gauge's reach, by 1.2 mm and 0.09 m within the default 5 km of Portland.

Once the pass reduces, its height moves back to epoch 2010.0, the epoch GEOID18 is defined for, by the vertical rate the [Nevada Geodetic Laboratory](https://geodesy.unr.edu/) measures at the GNSS station chosen for the gauge[^blewitt2018], the most certain within `gnss-radius-m` among those whose series spans `gnss-span-years`, or the nearest beyond it where none lies within. Each row records the frame change and the geoid height as `frame_shift` and `geoid_height`, the median of each over the kept samples, so they need not sum exactly to `height_navd88`, beside the station, its rate moved into NAD83(2011) as `rate_up_nad83`, the `land_shift` it gives, and `height_navd88_2010`. On `ellipsoid`, every one of those columns stays empty and a run reads neither the grid nor the rates. The land's rate is the one step no NOAA tool confirms, since NGL's rates at the anchors differ from HTDP's velocity model[^ngs2025] by as much as 1.01 mm a year, at Saco.

## Reducing a Pass

The comparisons with gauges closest to this one take the median of the samples around a gauge on each pass[^lichtman2025][^rong2026][^vegagimenez2025], which one stray sample barely moves, and the `median` reduction does the same. Lichtman and colleagues first dropped every sample beyond three median absolute deviations within each pass[^lichtman2025], about two standard deviations over normally distributed heights. The `clipped` reduction first drops every sample further than two standard deviations from that median, reading the standard deviation as the median absolute deviation scaled to equal it over normally distributed heights, as Bazzi and colleagues filtered each acquisition before comparing it with a gauge[^bazzi2025]. Each row carries the median absolute deviation of the samples kept, their count, their mean distance from the gauge, the first and last instant among them and the median of those instants, and where the gauge sits across the pass, read from [The Pass Schedule](schedule.md).

The site draws one Level 2 pass at each gauge where a pass gives a height[^swot2025], leaving out the gauges the lab drops, as [Screening the Readings](residuals.md#screening-the-readings) sets out. At each gauge it draws the pass whose height stands nearest the median of the heights above the ellipsoid the gauge's Level 2 passes give by the rules above under the other default settings, so the pass drawn stands for the gauge's typical pass, and of two passes equally near to a millimeter it draws the one with more usable samples. The figure opens on a map of the coast with each gauge as a pin, and pressing a pin, or picking the gauge in the strip above, opens that gauge's pass, Bar Harbor's first[^coops2026]. It reduces the pass in the browser by the rules above as a reader moves each setting, on the ellipsoid since the browser holds no geoid grid, keeping only the samples in the default quality band and leaving out every sample the surface map classifies as land. [`mise run docs:render`](../reproduce/tasks.md#docs) draws the passes out of the samples [`mise run data:fetch:swot`](../reproduce/tasks.md#data) fetched, and the drawing reads each height the selection rebuilds, never a Level 3 value.

[The Example Passes](../data/swot.md#the-example-passes) sets out which samples of each pass the task keeps and where it writes them.

## Stating the Uncertainty

The Unsmoothed file oversamples its grid, in that each pixel of 250 meters is a quarter of a resolution cell of 500 meters, so averaging *N* pixels narrows the random error by about the square root of *N* over four rather than of *N* (JPL D-56407 §4.1.3), and every uncertainty below reads a quarter of the samples as independent. The `uncertainty` setting names which one the table carries as the height's own, the bootstrap's by default, since it reads any reduction the same way.

| **Uncertainty** | **What It Reads** |
|---|---|
| `bootstrap` | *The standard error of the reduction over 1,000 resamples of the pass's samples by default, scaled by the square root of the count over the independent samples, since a resample draws single samples. Each pass draws from a generator of its own, seeded from `seed`, the cycle, the pass, and the gauge, over its samples in the order of their instants and, among the samples of one line, their positions, so a run draws the same resamples for every pass whatever other passes it reduces* |
| `analytic` | *The scaled deviation of the samples kept, over the square root of the independent samples, times the square root of π over two, the ratio of a median's standard error to a mean's over normally distributed values, so that $\sigma_{\text{analytic}} = \sqrt{\pi / 2} \, \hat{\sigma} / \sqrt{n / 4}$, where $\hat{\sigma}$ is the median absolute deviation of the $n$ samples kept times 1.4826* |
| `swot` | *The median of the random error the product states for each sample, read the same way, which Level 3 does not carry and so leaves empty* |

The table also carries the spread excess, the part of the samples' standard deviation that their stated random error leaves unexplained, reading the two as variances that add, which is empty wherever the level states no random error.

Every figure or statistic this page or a run computes from Level 3 is computed from AVISO's [Level 3 Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003) product[^aviso2024], under the license and with the changes [Credits](../data/index.md#credits) sets out, and implies no endorsement by AVISO or CNES.

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^aviso2024]: AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^osm2026]: OpenStreetMap contributors 2026. "Coastlines." *osmdata.openstreetmap.de*. <https://osmdata.openstreetmap.de/data/coastlines.html>.

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ngs2019]: National Geodetic Survey 2019. "GEOID18." *PROJ*. <https://cdn.proj.org/us_noaa_g2018u0.tif>.

[^blewitt2018]: Blewitt et al. 2018. "Harnessing the GPS Data Explosion for Interdisciplinary Science." *Eos* 99. <https://doi.org/10.1029/2018EO104623>

[^ngs2025]: National Geodetic Survey 2025. "HTDP – Horizontal Time-Dependent Positioning." Version 3.6.0. <https://geodesy.noaa.gov/TOOLS/Htdp/Htdp.shtml>.

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^bazzi2025]: Bazzi et al. 2025. "Assessing SWOT Interferometric SAR Altimetry for Inland Water Monitoring: Insights From Lake Léman." *Frontiers in Remote Sensing* 6: 1572114. <https://doi.org/10.3389/frsen.2025.1572114>

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.
