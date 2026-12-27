# From Samples to One Height

A SWOT pass measures many heights around a gauge, some over open water, some over land or a pier, and some the product flags as suspect, whereas the comparison with the gauge needs one height for each pass beside how far that height can be trusted. Averaging more samples narrows only the random part of a pass's error, since most of that error varies slowly over long distances[^hay2025], so a pass resting on two samples and a pass resting on forty are different observations, and the heights table carries the count and the spread of each beside its height. This page sets out how ***Tidemark*** chooses the samples around each gauge, rebuilds a height from each, moves those heights onto NAVD 88, reduces each pass to one height, and states its uncertainty.

[`tidemark run`](../reproduce/commands.md#tidemark-run) computes the `coasts` table, the `heights` table, and the `selection` table from [the samples table](../data/swot.md#the-samples-table), which it first brings up to date with the passes [`mise run data:fetch:swot l2 l3`](../reproduce/tasks.md#data) keeps, beside the coastline, the geoid grid, and the GNSS rates that [`mise run data:fetch:coast`](../reproduce/tasks.md#data), [`mise run data:fetch:geoid`](../reproduce/tasks.md#data), and [`mise run data:fetch:gnss`](../reproduce/tasks.md#data) write, and each setting named below is a flag of `tidemark run` and a key of the `[tool.tidemark]` table, as [Every Setting Declared Once](graph.md#every-setting-declared-once) sets out.

## Choosing a Level

Each pass at each gauge takes one height from AVISO's [Level 3 Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003) product[^aviso2024] wherever its samples within the search radius keep at least `min-samples` usable samples, five by default, and a second from PO.DAAC's Level 2 Unsmoothed file[^swot2025] where that file's samples keep as many. [Level 3's Differences](../data/swot.md#level-3-s-differences) explains how the two products differ, and an offset reads one product and stream alone, since it holds every part [the residual](comparison.md#the-residual-and-its-parts) sums. A pass whose two levels both fall short gives no height, and each row of the table names the level it was read from in its `product` column. A Level 3 pass up to cycle 32, pass 223 rests on Version C of the Level 2 processing, whereas every Level 2 pass is Version D. One sample carries no spread and two or three carry an unstable one, so five is the fewest a pass keeps. The `levels` setting names the order a pass takes the two levels in, Level 3 ahead of Level 2 by default, and Level 2 alone reads every pass from the level whose samples state their random error, the one the `weighted` reduction reads.

## Rebuilding a Height

Both levels give a sea surface height above the ellipsoid, with the ocean tide and the effect of air pressure and wind left in, since a gauge records the water level with both included. Both take out the tides that move the ground beneath a gauge rather than the water against it, meaning the solid Earth tide, the body's part of the pole tide, and the load tide, the last the crust's give under the ocean tide's weight, since the gauge rises and falls with the ground and records none of them. On the passes we fetched, the load tide within the default 5 km of a gauge came to a median of 8 mm either way and reached 35 mm.

- **A Level 2 height** *adds the crossover correction to `ssh_karin_2` and takes out the solid Earth tide, the body's part of the pole tide, and the load tide, `load_tide_fes`. JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (JPL D-56407) computes the crossover correction without applying it, and leaves the three tides in the height, taking them out only from the anomaly, where over land it keeps only the load tide in the ocean tide it removes (§4.1.3).*
- **A Level 3 height** *adds back to `ssha_unfiltered` the mean sea surface, the ocean tide, the correction for air pressure and wind, and the internal tide, the terms the [DUACS Level 3 handbook](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/handbook_duacs_SWOT_L3.pdf) names as removed (§6.1). Rong and colleagues rebuilt the total water level from this product by adding back the first three[^rong2026], and the internal tide joins them here since a gauge records the water's rise and fall with it. The load tide then comes out, since the file's `ocean_tide` holds the ocean tide and its load tide summed and only AVISO's Technical file separates the two, so each sample takes the median `load_tide_fes` of the Level 2 Expert samples of its pass within the radius, which JPL computes from the same FES2022 model. Across those Expert samples the load tide varied by a median of 1.3 mm and at most 5.1 mm, and a Level 3 pass the Level 2 fetch never kept has no height. The ocean's part of the pole tide goes back in, since the anomaly leaves the whole term out, read from the median `pole_tide` of the Expert samples of the pass over the ocean, so a Level 3 pass whose Expert samples within the radius all lie over land has no height either. The file names no ellipsoid for the sum, and its mean sea surface is CNES_CLS 2025, which AVISO publishes above WGS 84, so the heights table reads the sum as a height above WGS 84, on the level AVISO's anomaly and calibration give, which need not be Level 2's, as [What Sets the Level 3 Height's Level](#what-sets-the-level-3-height-s-level) measures*

No Level 3 file carries the solid Earth tide or the pole tide, so the Level 2 height takes out the first and the part of the second that moves the ground, and the two heights hold the same terms. Both heights then take out the permanent tide, which puts them on the tide-free system of the gauge survey. These corrections hold under the default `height` of `tide-free-height`, whereas `ssh-karin` or `ssh-karin-2` reads the Level 2 variable with the crossover correction added, and with the solid Earth, pole, and load tides left in, on the mean tide system, while a Level 3 height is rebuilt under every setting. The height a sample's departure from the mean sea surface reads takes out the three tides under every setting, reading `ssh_karin` and `ssh_karin_quality` under `ssh-karin` and `ssh_karin_2` and `ssh_karin_2_quality` under the other two. Each term below separates a SWOT height from the gauge's reading, beside whether the gauge reads it and what $h_S$, the height a pass reduces to, does with it.

<!-- tidemark-heights-corrections -->

| **Term** | **In a Gauge Reading** | **In $h_S$** | **Reason** |
|---|---|---|---|
| Crossover correction | No | Applies | The roll and phase errors the crossover calibration estimates tilt the measured surface without moving the water, so Level 2 adds `height_cor_xover` as its `comment` attribute directs, Level 3 keeps the `calibration` its anomaly carries, and [The Last Correction](../findings/offsets.md#the-last-correction) draws the spread with each left out |
| Dry troposphere | No | Applies | The delay dry air puts on the radar pulse moves no water, and the product applies `model_dry_tropo_cor` to `ssh_karin` and `ssh_karin_2` alike (§4.3.6) |
| Dynamic atmospheric correction | Yes | Keeps | Air pressure and wind raise and lower the sea itself, so the gauge reads their effect, which `ssh_karin_2` keeps and Level 3 adds back as `dac`, as Rong and colleagues did to rebuild the total water level[^rong2026] |
| Internal tide | Yes | Keeps | The internal tide raises and lowers the surface above waves running along the layers of the water beneath it, so the gauge reads it, and JPL D-56407 takes `internal_tide_hret` out of the anomaly alone, whereas Level 3 adds `internal_tide` back as the handbook sets out (§6.1) |
| Ionosphere | No | Applies | The delay the ionosphere puts on the radar pulse moves no water, and the product applies `iono_cor_gim_ka` to `ssh_karin` and `ssh_karin_2` alike (§4.3.6) |
| Load tide | No | Backs out | The weight of the ocean tide bends the crust, which carries the gauge with it, so the gauge reads none of it, and both `ocean_tide_fes` and Level 3's `ocean_tide` hold its short-period part, so both levels take out `load_tide_fes` |
| Long-period equilibrium tide | Yes | Keeps | The fortnightly and longer tides raise and lower the water as the short-period tide does, so the gauge reads them, and `ssh_karin_2` keeps them, whereas Level 3 adds them back within `ocean_tide` |
| Long-period nonequilibrium tide | Yes | Keeps | The sea's departure from the long-period equilibrium tide moves the water as well, so the gauge reads it, and `ssh_karin_2` keeps it, whereas Level 3 adds it back within `ocean_tide` |
| Mean sea surface | Yes | Keeps | The gauge reads the whole water level, its mean included, so Level 3 adds `mss` back to the anomaly, whereas `ssh_karin_2` is already a height above the ellipsoid |
| Permanent tide | No, since the NAD83(2011) heights GEOID18 is fit to are tide-free, whatever tide system NAVD 88 itself is on | Backs out | The product's `solid_earth_tide` leaves out the constant part of the body tide, putting each height on the mean tide system, whereas the NAD83(2011) heights GEOID18 is fit to are tide-free, so each sample takes out the permanent displacement of the crust at its latitude that equation 7.14a of the [IERS Conventions (2010)](https://www.iers.org/IERS/EN/Publications/TechnicalNotes/tn36.html) gives, as Hay and colleagues put the permanent tide back into their buoys' heights to compare them with SWOT's[^hay2025] |
| Pole tide | Its ocean part | Backs out | Over the ocean `pole_tide` sums the solid Earth, ocean, and load pole tides, and over land it leaves the ocean one out (§4.3.5), so a sample over the ocean takes out 0.475 of it, the share the Love numbers of the [IERS Conventions (2010)](https://www.iers.org/IERS/EN/Publications/TechnicalNotes/tn36.html) give the ground's own motion, and a sample over land takes out all of it. The Level 3 anomaly leaves the whole term out, so a Level 3 sample adds the rest back, whereas Ray and colleagues took the ocean pole tide out of each gauge series[^ray2023] |
| Sea state bias | No | Applies | The radar reads the surface nearer the wave troughs than its mean, and the product takes the bias out before it makes `ssh_karin` and `ssh_karin_2`, from `sea_state_bias_cor` and `sea_state_bias_cor_2`, which differ in their wave heights and winds and are both zero over land (§4.3.7) |
| Short-period ocean tide | Yes | Keeps | The tide raises and lowers the water against the gauge's sensor, so the gauge reads it in full, and `ssh_karin_2` keeps it, whereas Level 3 adds `ocean_tide` back to the anomaly, and [Against the FES Tide](../findings/tides.md#against-the-fes-tide) sets it against each gauge's fitted tide |
| Solid Earth tide | No | Backs out | The body tide moves the ground and the gauge together, so the gauge reads none of it, and the Level 3 anomaly already leaves it out |
| Wet troposphere | No | Substitutes | Near the coast, land in the radiometer's view spoils its reading of the water vapor that delays the radar, where a weather model's correction kept more valid measurements[^gomezenri2026], and of the 894 passes at the six anchors 823 keep five samples of `ssh_karin_2` within the radius against 264 of `ssh_karin`, where the 264 passes both keep differ by 0.5 cm in the median against a spread of 2.4 cm, so $h_S$ reads `ssh_karin_2`, and the `height` setting reads either product height in its place. `ssh_karin_2` also swaps the sea state bias, since `ssh_karin` takes `rad_wet_tropo_cor` and `sea_state_bias_cor` where `ssh_karin_2` takes `model_wet_tropo_cor` and `sea_state_bias_cor_2` (§4.1.3) |

<!-- /tidemark-heights-corrections -->

### A Void Ocean Tide

A Level 2 height never subtracts `ocean_tide_fes`, since both the height and the gauge keep the ocean tide. The product leaves `ocean_tide_fes` empty where the surface is neither open ocean nor floating ice, and gives the load tide alone there. An empty `ocean_tide_fes` changes only the share of the pole tide a sample takes out, since `pole_tide` carries the whole term, of which a sample with a filled `ocean_tide_fes` takes out 0.475 and a sample with an empty one takes out all. The load tide stays, since `load_tide_fes` is filled wherever `ocean_tide_fes` is empty. A Level 2 sample with an empty `ocean_tide_fes` therefore keeps its height, with no fitted or product tide filled in, and the load and pole terms read each sample's own values.

Of the 2,300,782 Level 2 Expert samples and the 131,358,028 Level 2 Unsmoothed samples the fetch keeps, none lacks an `ocean_tide_fes`, a `load_tide_fes`, or a `pole_tide`. Within the default 5 km of a gauge, none of the 2,796 Level 2 Expert samples that meet every condition and carry `ssh_karin_2` lacks those terms or a crossover correction either, so no empty term removes a sample and no pass at any gauge, and with no empty `ocean_tide_fes` there is no load or pole term to size at any gauge. The pass counts below read the Level 2 Expert samples alone, where a pass gives a height once at least `min-samples` of its samples keep one.

| **Gauge** | **Samples Removed** | **Expert Passes with a Sample** | **Expert Passes with a Height** |
|---|---|---|---|
| Back River Bridge, Arrowsic | 0 | 6 | 0 |
| Bar Harbor | 0 | 68 | 3 |
| Cape Neddick River at Shore Road, York | 0 | 20 | 0 |
| Chebeague Island | 0 | 154 | 110 |
| Cutler Farris Wharf | 0 | 76 | 12 |
| Damariscotta River, East Boothbay | 0 | 41 | 0 |
| Department of Marine Resources, Boothbay Harbor | 0 | 36 | 0 |
| Eastport | 0 | 3 | 0 |
| Fort Popham, Phippsburg | 0 | 83 | 2 |
| GMRI Pier, Portland | 0 | 4 | 0 |
| Jordan's Pier, Milbridge | 0 | 60 | 0 |
| Kennebunkport | 0 | 39 | 0 |
| Port Clyde, St. George | 0 | 66 | 5 |
| Portland | 0 | 9 | 0 |
| Saco River at Camp Ellis near Saco | 0 | 16 | 0 |
| Scarborough River | 0 | 18 | 0 |
| Stonington Harbor | 0 | 101 | 43 |
| Town Pier, Jonesport | 0 | 24 | 0 |
| Wells | 0 | 16 | 0 |

Six gauges of the 19 hold a Level 2 Expert pass with a height, 175 passes in all.

## What Sets the Level 3 Height's Level

A Level 3 height sits above the Level 2 height at the same pixels, and nothing in either product says by how much. The sum rebuilt above takes its level from the anomaly, which AVISO refers to the mean sea surface over a fixed reference period and sets so that the mean anomaly over 1993 is zero[^pujol2016], a mean the DUACS FAQ takes over the global ocean beside the [reference periods](https://duacs.cls.fr/faq/what-are-the-product-specification/altimeter-reference-period-and-absolute-reference/) the nadir altimeters are brought to. Pujol and colleagues estimate at nearly 0.6 cm the bias that convention brought to the delayed-time anomalies between DT2010 and DT2014[^pujol2016], which is the size of that change and no estimate of this difference. The 5 cm the handbook gives sits in §4.4.1.1 as a property of the mean dynamic topography and not of `ssha`, so it does not account for the step either. No document we read gives the constant, and none states that Level 3's sum and Level 2's height share a level, so the heights table takes none from the gauges, since the gauges are what each height is checked against.

Both products are then measured against each other, pixel by pixel. Within a pass at a gauge, and within 10 km of it, the `unsmoothed-reach-m` the fetch keeps, each Level 3 sample takes the nearest Level 2 Unsmoothed sample of the same pass within 1 km, both read under the default settings, and $D$ is the median over those pairs of the Level 3 height less the Level 2 height. A processing's level $S$ is the median of $D$ over its gauge-passes. Across cycles 001 to 058 the store holds 6,107,353 such pairs, in 2,107 gauge-passes of the reprocessed files and 1,975 of the forward ones, of which 642 and 599 hold pairs beyond 5 km of the coast, the distance each Level 3 sample's `coastline_distance` gives.

<details>
<summary>Each processing's level and its anchor residuals as a table</summary>

| **Processing** | **Gauge-Passes** | **$S$ (cm)** | **$D$ by Cycle (cm)** | **Anchor Passes, Level 3** | **Anchor Median Residual, Level 3 (cm)** | **Anchor Passes, Level 2** | **Anchor Median Residual, Level 2 (cm)** |
|---|---|---|---|---|---|---|---|
| Reprocessed | 2,107 | 3.81 | 0.3 to 6.6 | 433 | 4.68 | 425 | 0.63 |
| Forward | 1,975 | 6.53 | 3.5 to 11.7 | 405 | 7.98 | 392 | 1.60 |

</details>

The level depends on the processing by 2.7 cm with every pair counted, near the coast and away from it, and it varies from cycle to cycle within each by more than the 0.6 cm the 1993 convention moved it between versions, with a spread across cycles of 6.3 cm for the reprocessed files and 8.2 cm for the forward ones. Beyond 5 km of the coast the two processings sit within 0.4 cm of each other, at 3.66 and 3.29 cm, whereas within 5 km of the coast the reprocessed files read 3.83 cm and the forward files 6.73 cm, so the difference between processings sits at the coast and the forward files carry it. Beyond 5 km of the coast the spread across cycles is 7.3 cm for the reprocessed files and 9.9 cm for the forward ones, so the variation from cycle to cycle does not come from the coast. The anchors' residuals are each height less its gauge, rather than the Level 3 height less the Level 2 height, so they measure a different quantity from $S$. Each anchor median in the table is the median over all six anchors of each anchor's median residual in the `residuals` table, where every row rests on 392 to 433 anchor passes across all six anchors, showing the same upward step from Level 2 to Level 3 in both processings and the wider step in the forward files.

<details>
<summary>The level of each cycle as a table</summary>

| **Cycle** | **Processing** | **Gauge-Passes** | **$D$ (cm)** | **$D$ within 5 km of the coast (cm)** | **$D$ beyond 5 km of the coast (cm)** |
|---|---|---|---|---|---|
| 001 | Reprocessed | 44 | 4.18 | 4.19 | 4.59 |
| 002 | Reprocessed | 66 | 2.44 | 2.44 | 2.08 |
| 003 | Reprocessed | 80 | 2.64 | 2.64 | 2.32 |
| 004 | Reprocessed | 65 | 4.49 | 4.53 | 4.52 |
| 005 | Reprocessed | 80 | 3.17 | 3.17 | 3.54 |
| 006 | Reprocessed | 74 | 4.81 | 4.81 | 4.78 |
| 007 | Reprocessed | 73 | 4.21 | 4.21 | 4.67 |
| 008 | Reprocessed | 38 | 4.33 | 4.32 | 4.56 |
| 009 | Reprocessed | 80 | 4.72 | 4.72 | 5.16 |
| 010 | Reprocessed | 80 | 4.87 | 4.87 | 3.25 |
| 011 | Reprocessed | 71 | 4.26 | 4.26 | 5.00 |
| 012 | Reprocessed | 56 | 5.79 | 5.79 | 5.63 |
| 013 | Reprocessed | 56 | 2.41 | 2.40 | 2.44 |
| 014 | Reprocessed | 79 | 2.81 | 2.81 | 0.39 |
| 015 | Reprocessed | 79 | 3.13 | 3.16 | 2.82 |
| 016 | Reprocessed | 55 | 4.54 | 4.55 | 4.41 |
| 017 | Reprocessed | 74 | 5.63 | 5.63 | 5.99 |
| 018 | Reprocessed | 67 | 0.33 | 0.33 | −0.25 |
| 019 | Reprocessed | 76 | 2.47 | 2.52 | 2.29 |
| 020 | Reprocessed | 62 | 1.73 | 1.75 | 1.81 |
| 021 | Reprocessed | 48 | 3.57 | 3.57 | 3.00 |
| 022 | Reprocessed | 69 | 4.42 | 4.42 | 4.57 |
| 023 | Reprocessed | 67 | 4.38 | 4.38 | 4.19 |
| 024 | Reprocessed | 80 | 1.62 | 1.64 | 0.80 |
| 025 | Reprocessed | 80 | 6.64 | 6.70 | 7.01 |
| 026 | Reprocessed | 57 | 3.96 | 3.96 | 6.09 |
| 027 | Reprocessed | 71 | 4.61 | 4.62 | 4.38 |
| 028 | Reprocessed | 79 | 5.52 | 5.52 | 5.58 |
| 029 | Reprocessed | 62 | 4.07 | 4.07 | 3.08 |
| 030 | Reprocessed | 76 | 3.08 | 3.08 | 2.37 |
| 031 | Reprocessed | 63 | 4.20 | 4.22 | 4.04 |
| 032 | Forward | 46 | 7.81 | 7.96 | 5.75 |
| 033 | Forward | 65 | 6.37 | 6.37 | 4.42 |
| 034 | Forward | 62 | 5.85 | 6.56 | 4.21 |
| 035 | Forward | 79 | 4.50 | 4.70 | 2.14 |
| 036 | Forward | 79 | 4.73 | 4.73 | 1.76 |
| 037 | Forward | 71 | 6.77 | 6.86 | 5.02 |
| 038 | Forward | 79 | 6.53 | 6.53 | 2.78 |
| 039 | Forward | 60 | 7.09 | 7.16 | 2.50 |
| 040 | Forward | 80 | 6.43 | 6.94 | 0.63 |
| 041 | Forward | 59 | 6.86 | 7.04 | 2.29 |
| 042 | Forward | 80 | 7.89 | 7.92 | 4.30 |
| 043 | Forward | 71 | 8.06 | 8.06 | 2.07 |
| 044 | Forward | 80 | 8.45 | 8.52 | 4.25 |
| 045 | Forward | 80 | 9.85 | 10.65 | 7.15 |
| 046 | Forward | 67 | 11.74 | 11.92 | 9.53 |
| 047 | Forward | 79 | 9.62 | 10.44 | 2.95 |
| 048 | Forward | 76 | 7.19 | 7.33 | 3.79 |
| 049 | Forward | 79 | 4.69 | 4.69 | −0.40 |
| 050 | Forward | 78 | 5.58 | 5.72 | 2.12 |
| 051 | Forward | 70 | 4.87 | 4.92 | 3.04 |
| 052 | Forward | 80 | 4.24 | 4.43 | 2.06 |
| 053 | Forward | 80 | 3.55 | 3.55 | 0.42 |
| 054 | Forward | 72 | 6.21 | 6.21 | 3.34 |
| 055 | Forward | 64 | 5.25 | 5.48 | 4.91 |
| 056 | Forward | 79 | 3.58 | 3.58 | 1.13 |
| 057 | Forward | 80 | 5.25 | 5.90 | 3.95 |
| 058 | Forward | 80 | 8.28 | 8.28 | 5.74 |

</details>

The Level 2 sea state bias, `sea_state_bias_cor_2`, which the product sets to zero over land (§4.3.7 of JPL D-56407), and the model wave height, `swh_model`, sit outside the variables the stored Expert parts keep, so they were checked against PO.DAAC's Expert files over the wider 20 km reach kept before `unsmoothed-reach-m` narrowed to 10 km. Among the 28,084,592 of those 28,385,423 pairs that joined to an Expert file, `sea_state_bias_cor_2` is zero at 46.1 percent of the forward pairs and 45.2 percent of the reprocessed pairs within 5 km of the coast and at none beyond it. The step varies with `swh_model` in the forward files more than in the reprocessed ones. Split at the pooled thirds of that wave height, at most 0.61 m, up to 0.99 m, and above it, the median over the forward pairs of the Level 3 height less the Level 2 height reads 5.0, 4.5, and 6.0 cm, and its correlation with wave height is 0.21 within 5 km of the coast and 0.15 beyond, whereas that median over the reprocessed pairs reads 4.1, 3.3, and 3.7 cm, with correlations of 0.02 and 0.05. The step does not rise steadily with wave height in either processing, and the wave height accounts for little of it, so the zero sea state bias at the coast and the wave height leave the step unexplained.

The Level 3 height is therefore stated as conventional, keeping the level AVISO's anomaly gives it with no constant tied to Level 2, since a constant per processing would be fitted to a quantity that changes with the cycle and, in the forward files, with the distance from the coast. The Level 2 level is itself uncertain, since Hay and colleagues read it as −1.0 cm, with a standard deviation of 3.3 cm, against buoys in Bass Strait[^hay2025], and no independent height has settled it on this coast, so a tie to Level 2 would move the Level 3 height onto a level no better known.

That decision is checked on the passes of cycles 060 to 064, held back from the measurement above since earlier cycles and the Level 2 passes at Fore River, Machias, and Bath have already been scored. Before any Level 3 pass of cycles 060 to 064 is read, the check computes the same matched pairs within 10 km of each gauge across those five forward cycles and reads three statistics: the pooled forward level $S$, the spread of the per-cycle median $D$ across the five cycles, and the difference between the median $D$ within 5 km of the coast and beyond 5 km of the coast. A single forward constant would hold well enough to revisit tying Level 3 to Level 2 only if $S$ stays within 1.0 cm of the 6.53 cm measured over cycles 032 to 058, the spread of $D$ across cycles 060 to 064 stays within 2.0 cm, and the difference between the coastal and offshore medians stays within 1.0 cm, whereas exceeding any of those three bounds confirms leaving Level 3 conventional. AVISO has published Level 3 Unsmoothed passes through cycle 058 alone, whereas PO.DAAC's Level 2 files reach cycle 060, so zero Level 3 passes from cycles 060 to 064 exist in the fetched store and the check waits on their publication, beside the other cycle-60 holdouts in [Retrying With More Data](../findings/corrections.md#retrying-with-more-data).

## Selecting the Samples

A sample counts toward a pass's height where it sits within `radius-m` of the gauge, 5 km by default, measured on the sphere the fetch measures its reach on, and where it meets every condition below that its level carries a column for:

- **Quality** *reads the band of the height a Level 2 sample carries, keeping the band `quality-flag` names and every band ranked above it, from good down to bad, whereas a Level 3 sample counts as good at a `quality_flag` of good or eclipse, the two values the DUACS handbook recommends keeping (§2.5)*
- **The coast** *reads each sample's `coastline_distance`, its distance on the sphere to the nearest point of the OpenStreetMap coastline[^osm2026], the line between the sea and the land at mean high water springs, negative on the land side, which holds any river upstream of where the coastline crosses its mouth, and positive at sea. A `min-coast-distance-m` of zero therefore keeps every sample, and one above zero keeps the samples at least that far out to sea, so its default of 1 leaves out every sample on the land side*
- **The surface** *reads a Level 2 sample's surface type, from a map built from MODIS and GlobCover, keeping the types `surfaces` names, open ocean and continental water by default*
- **The track** *reads each sample's `cross_track_distance`, its distance from the nadir track, keeping the samples between `min-cross-track-m` and `max-cross-track-m` on either side of the track, and every sample by default*

Level 3 carries no surface type, since the editing that set its `quality_flag` already read it (§2.5), so that condition keeps every Level 3 sample. The coast condition reads both levels alike, from the source AVISO builds the Level 3 land-sea mask from (§4.6.1.3), so a sweep of `min-coast-distance-m` reads one definition at both levels, and its default of 1 leaves out the Level 3 samples on the land side as well. The `selection` table reports, for every gauge and each level holding a sample within the radius, the passes and the samples there, the share of them each condition removes, and the passes left with enough usable samples beside those the heights table reads from that level.

<!-- tidemark-offer -->

The coastline this page reads is a derivative database under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), and [`tidemark fetch coast`](/reproduce/commands.md#tidemark-fetch-coast) makes a free copy of the cut.

<!-- /tidemark-offer -->

### Two Coastlines Compared

The `coasts` table compares, at every gauge holding a Level 2 Unsmoothed sample within the radius, each sample's `coastline_distance` with the `distance_to_coast` the Level 2 file gives it, which the Expert file measures for the 2 km pixel holding the sample and signs negative on the land side, although JPL D-56407 describes it as zero over land (§4.1.5). Each row carries the median of the first less the second, the 90th percentile of that difference's absolute value, which reads a difference of either sign alike, and the share of the samples the two place on opposite sides of the coast, so a reader sees where the two coastlines disagree before the selection reads either.

## Reaching NAVD 88

Every gauge series reads on NAVD 88, Bar Harbor's and Camp Ellis's through the [offset](../data/stations.md#the-navd-88-offset) the station catalog measures for each, so on the `reference` setting's default of `navd88` each height moves onto that datum through the steps Fan and colleagues took the other way, moving their East Coast gauges from NAVD 88 into ITRF2014[^fan2026]. The conversion reads SWOT's heights in that same realization, since JPL's [reference frame slides](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/SWOT_ReferenceFrameAndSurfaces_20250519.pdf) state that the products use it through Version D (slides 4 and 5) and the mission's [*Science Data Products User Handbook*](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) that they adopted it as of the beginning of the mission (§3.3.2). Each sample's height above WGS 84 is read as its height in ITRF2014, whose GRS80 ellipsoid sits within 0.1 mm of WGS 84 along the Maine coast, and moved to NAD83(2011) through the time-dependent transformation NGS publishes in the [EPSG registry](https://epsg.org/), at the sample's own position and instant, and the [GEOID18](https://geodesy.noaa.gov/GEOID/GEOID18/) geoid height at that position[^ngs2019] is then subtracted. Both steps run before the pass reduces, since both change across a gauge's reach, by 1.2 mm and 0.09 m within the default 5 km of Portland.

Once the pass reduces, its height moves back to epoch 2010.0, the epoch GEOID18 is defined for, by the vertical rate the [Nevada Geodetic Laboratory](https://geodesy.unr.edu/) measures at the GNSS station chosen for the gauge[^blewitt2018], the most certain within `gnss-radius-m` among those whose series spans `gnss-span-years`, or the nearest beyond it where none lies within. Each row records the frame change and the geoid height as `frame_shift` and `geoid_height`, the median of each over the kept samples, so they need not sum exactly to `height_navd88`, beside the station, its rate moved into NAD83(2011) as `rate_up_nad83`, the `land_shift` it gives, and `height_navd88_2010`. On `ellipsoid`, every one of those columns stays empty and a run reads neither the grid nor the rates. The land's rate is the one step no NOAA tool confirms, since NGL's rates at the anchors differ from HTDP's velocity model[^ngs2025] by as much as 1.01 mm a year, at Saco.

## Reducing a Pass

The comparisons with gauges closest to this one take the median of the samples around a gauge on each pass[^lichtman2025][^rong2026][^vegagimenez2025], which one stray sample barely moves, and the `median` reduction does the same. Lichtman and colleagues first dropped every sample beyond three median absolute deviations within each pass[^lichtman2025], about two standard deviations over normally distributed heights. The `clip-deviations` setting, where set, first drops every sample further than that many standard deviations from the median, reading the standard deviation as the median absolute deviation scaled to equal it over normally distributed heights, as Bazzi and colleagues filtered each acquisition at two standard deviations before comparing it with a gauge[^bazzi2025]. Beside the median, the `reduction` setting takes each of these:

- The samples' mean
- The sample nearest the gauge, or the samples' mean weighted by inverse distance, the two ways Fan and colleagues read SWOT at a gauge[^fan2026], the weight taken here as the inverse square since they state no power
- A linear interpolation to the gauge across the samples, where Hay and colleagues interpolated the 2 km grid bilinearly to each buoy[^hay2025]
- A mean weighted by a Gaussian of each sample's distance, whose standard deviation of half the radius is our own choice, since none of these comparisons weighted by a Gaussian, and leaves a sample at the radius's edge e⁻² the weight of one at the gauge
- A mean weighted by each sample's stated random error
- A plane fit to the samples, read at the gauge, which gives no height where the samples lie on one line and leave the plane's tilt across it unfixed, or where they fix it so loosely that the plane's height at the gauge varies more than a single sample's does, as on a narrow strip of samples to one side of it

In the Severn, the median outperformed linear and cubic extrapolation and several forms of kriging[^lichtman2025]. Each row carries the median absolute deviation of the samples kept, their count, their mean distance from the gauge, the first and last instant among them and the median of those instants, and where the gauge sits across the pass, read from [The Pass Schedule](schedule.md).

The site draws one Level 2 pass at each gauge where a pass gives a height[^swot2025], leaving out the gauges the lab drops, as [Screening the Readings](residuals.md#screening-the-readings) sets out. At each gauge it draws the pass whose height stands nearest the median of the heights above the ellipsoid the gauge's Level 2 passes give by the rules above under the other default settings, so the pass drawn stands for the gauge's typical pass, and of two passes equally near to a millimeter it draws the one with more usable samples. The figure opens on a map of the coast with each gauge as a pin, and pressing a pin, or picking the gauge in the strip above, opens that gauge's pass, Bar Harbor's first[^coops2026]. It reduces the pass in the browser by the median, alone or after a clip at two standard deviations, as a reader moves each setting, on the ellipsoid since the browser holds no geoid grid, keeping only the samples in the default quality band and leaving out every sample the surface map classifies as land. [`mise run docs:render`](../reproduce/tasks.md#docs) draws the passes out of the samples [`mise run data:fetch:swot`](../reproduce/tasks.md#data) fetched, and the drawing reads each height the selection rebuilds, never a Level 3 value.

[The Example Passes](../data/swot.md#the-example-passes) sets out which samples of each pass the task keeps and where it writes them.

## Stating the Uncertainty

The Unsmoothed file oversamples its grid, in that each pixel of 250 meters is a quarter of a resolution cell of 500 meters, so averaging *N* pixels narrows the random error by about the square root of *N* over four rather than of *N* (JPL D-56407 §4.1.3), and every uncertainty below reads a quarter of the samples as independent. The `uncertainty` setting names which one the table carries as the height's own, the bootstrap's by default, since it reads any reduction the same way.

| **Uncertainty** | **What It Reads** |
|---|---|
| `bootstrap` | *The standard error of the reduction over 1,000 resamples of the pass's samples by default, scaled by the square root of the count over the independent samples, since a resample draws single samples, and leaving out each resample the reduction gives no height for, such as one leaving the gauge outside its samples under `linear`. Under the median with no clip, a pass of at most 1,000 samples draws nothing and reads instead the exact limit those resamples approach, since the median of each resample is one order statistic of the samples or the mean of two, whose laws are binomial sums. Each pass draws from a generator of its own, seeded from `seed`, the cycle, the pass, and the gauge, over its samples in the order of their instants and, among the samples of one line, their positions, so a run draws the same resamples for every pass whatever other passes it reduces* |
| `analytic` | *The scaled deviation of the samples kept, over the square root of the independent samples, times the square root of π over two, the ratio of a median's standard error to a mean's over normally distributed values, so it reads the median's standard error whatever the reduction, and so that $\sigma_{\text{analytic}} = \sqrt{\pi / 2} \, \hat{\sigma} / \sqrt{n / 4}$, where $\hat{\sigma}$ is the median absolute deviation of the $n$ samples kept times 1.4826* |
| `swot` | *The median of the random error the product states for each sample, read the same way, which Level 3 does not carry and so leaves empty* |

The table also carries the spread excess, the part of the samples' standard deviation that their stated random error leaves unexplained, reading the two as variances that add, which is empty wherever the level states no random error.

Every figure or statistic this page or a run computes from Level 3 is computed from AVISO's [Level 3 Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003) product[^aviso2024], under the license and with the changes [Credits](../data/index.md#credits) sets out, and implies no endorsement by AVISO or CNES.

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>

[^aviso2024]: AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>

[^ray2023]: Ray et al. 2023. "Offsets in Tide-Gauge Reference Levels Detected by Satellite Altimetry: Ten Case Studies." *Journal of Geodesy* 97(12): 110. <https://doi.org/10.1007/s00190-023-01800-7>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^pujol2016]: Pujol et al. 2016. "DUACS DT2014: The New Multi-Mission Altimeter Data Set Reprocessed over 20 Years." *Ocean Science* 12(5): 1067–1090. <https://doi.org/10.5194/os-12-1067-2016>

[^osm2026]: OpenStreetMap contributors 2026. "Coastlines." *osmdata.openstreetmap.de*. <https://osmdata.openstreetmap.de/data/coastlines.html>.

[^fan2026]: Fan et al. 2026. "Assessing the Consistency of Coastal Sea Surface Height Measurements From SWOT Altimetry and Tide Gauges Along the U.S. East Coast." *Acta Geodynamica et Geomaterialia* 23(3): 393–402. <https://doi.org/10.13168/agg.2026.0026>

[^ngs2019]: National Geodetic Survey 2019. "GEOID18." *PROJ*. <https://cdn.proj.org/us_noaa_g2018u0.tif>.

[^blewitt2018]: Blewitt et al. 2018. "Harnessing the GPS Data Explosion for Interdisciplinary Science." *Eos* 99. <https://doi.org/10.1029/2018EO104623>

[^ngs2025]: National Geodetic Survey 2025. "HTDP – Horizontal Time-Dependent Positioning." Version 3.6.0. <https://geodesy.noaa.gov/TOOLS/Htdp/Htdp.shtml>.

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^bazzi2025]: Bazzi et al. 2025. "Assessing SWOT Interferometric SAR Altimetry for Inland Water Monitoring: Insights From Lake Léman." *Frontiers in Remote Sensing* 6: 1572114. <https://doi.org/10.3389/frsen.2025.1572114>

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.
