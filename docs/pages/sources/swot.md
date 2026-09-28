# The Satellite Passes

Each time the Surface Water and Ocean Topography (*SWOT*) satellite passes over the Gulf of Maine, it measures the height of the sea across two wide swaths either side of its track, and wherever a swath reaches a gauge, the pass is a second reading of the water that gauge records. This page sets out which passes ***Tidemark*** keeps, what it keeps of each one, and how the samples near the gauges become one table, whereas [Gauges and Gaps](coverage.md) names the gauges those samples are set beside.

## The Passes Kept

The passes come from PO.DAAC's [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://doi.org/10.5067/SWOT-SSH-D) product, Version D, which the archive publishes as four files for every pass. The fetch reads the Expert file, which carries every variable the Basic and WindWave files hold beside the terms of each correction applied to it, and it takes every pass whose footprint crosses a box drawn around the 50 km reach of every gauge in the [station catalog](stations.md), from the first pass the archive holds to the newest. The passes up to 2023-07-10 come from the orbit SWOT flew in its first months, which passed over the same ground every day, and only one of its tracks reaches the gauges, whereas the passes from 2023-07-28 on follow the 21-day orbit [The Satellite’s Reading](../related-work/satellite.md) describes. Every gauge the catalog holds counts, a retired one included, so a gauge retiring never changes which passes are kept.

The 50 km is the setting `reach-m`, the radius Vega-Gimenez and colleagues settled on after testing radii out to 100 km, since their differences from the gauges were smallest between 40 and 60 km[^vegagimenez2025]. Their comparison removed the tide from both series and estimated no datum. The radius within which the comparison sets a sample beside a gauge, `radius-m`, can be no wider, so every sample that radius reaches is already kept, and testing a wider radius means first raising `reach-m` in the `[tool.tidemark]` table of `pyproject.toml`, which the fetch reads, after which the next fetch downloads and cuts every pass again.

The archive can list several files for one pass, because it makes a pass's file again whenever it reprocesses the mission's data or produces a file a second time, and it leaves the earlier file listed. Of the files for one pass, the fetch keeps the one to use under the rules the [SWOT Science Data Products User Handbook](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) and the [release note for Version D](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/SWOT_VersionD_KaRIn_Products_Release_Note_20250423b.pdf) set out:

1. The file of the latest major version of the product
2. The reprocessed file over the one forward processing made shortly after the pass, where both exist
3. The file of the latest minor version
4. The file made most recently, which the handbook numbers with its product counter

## The Part Each Pass Keeps

A pass is half an orbit, running from the far south of the satellite's track to the far north or back, so only a sliver of it lies near Maine. The fetch downloads each pass whole, about 34 MB, and keeps every variable on each line across the two swaths that crosses the box drawn around the reach of every gauge, which comes to about a megabyte a pass. Every value stays exactly as the product stores it, so the part kept reads back to the same numbers as the whole pass, with every variable the Expert file publishes on hand, the ones the samples table leaves out included.

- A pass the archive lists over the box, but none of whose lines cross it, is kept as a file holding no line, so the next fetch counts it as present rather than downloading it again.
- The passes land in `data/swot/SWOT_L2_LR_SSH_D/Expert/`, one file per pass under the name the archive gives it, beside a `manifest.json` recording the collection, the file, the reach, and the box. A gauge the catalog gains no further north, south, east, or west than the gauges it already holds leaves that manifest as it was, so the next fetch downloads nothing for it and writes the table again with the samples within reach of the new gauge. A gauge past them widens the box, which, like a reach of another distance, empties the directory, and the next fetch downloads and cuts every pass again.
- A pass the archive has since made a newer file of loses the part cut from its older file, so no pass is read twice.

## Fetching the Passes

`mise run data:fetch:swot` lists the passes through [NASA Earthdata](https://search.earthdata.nasa.gov/), downloads each pass the directory does not hold yet from PO.DAAC's archive, several at once, and cuts each one on one of the machine's processor cores as it lands, before writing the samples table beside them. It logs in with the login `mise run data:login` saved, and where none is saved, a fetch run at a terminal asks for one, as [From a Fresh Clone](../reproduce/clone.md) sets out.

- A rerun downloads only the passes the archive has published since, beside any pass whose download failed, and then writes the table again from every pass the directory holds.
- A pass that fails to download leaves every other pass in place, and the fetch names how many failed and exits with an error, so a script running it knows to run it again.
- `mise run data:fetch:swot -- --threads 8` changes how many passes download at once.

## The Samples Table

`samples.parquet` holds one row per sample within reach of a gauge across every pass, each column named as JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (*JPL D-56407*) names the variable it holds. A line the product filled with nothing carries neither an instant nor a height, so its samples are left out.

- Where and when a sample was measured, meaning `latitude`, `longitude` from -180 to 180 degrees, and `time` in UTC, beside the pass's `cycle_number` and `pass_number` and its `crid`, the identifier naming the software and inputs that produced it
- The two heights above the ellipsoid, `ssh_karin`, corrected for the water vapor in the air by the satellite's radiometer, and `ssh_karin_2`, corrected for it by a weather model, each with its own correction for the effect of waves on the radar, beside `ssh_karin_uncert`, the random error either one carries, and the ellipsoid itself, `ellipsoid_semi_major_axis` and `ellipsoid_flattening`, read off each file, which names the WGS 84 ellipsoid
- The corrections a comparison removes or adds back, which are the ocean tide `ocean_tide_fes`, the load tide `load_tide_fes`, whose short-period part the ocean tide already includes, the pole, solid Earth, and internal tides, the sea's response to air pressure and wind `dac`, the mean sea surface, and the crossover correction `height_cor_xover`, which the product computes but adds to no height
- The conditions a sample was measured in, covering `cross_track_distance` from the satellite's track, `distance_to_coast`, the wave height `swh_karin`, and the flags for rain, ice, and the kind of surface beneath the sample, each read as the name the product gives its code

Each height's quality flag is a set of bits naming what lowered the quality rather than the quality itself, so the table keeps its integer, such as `ssh_karin_qual`, beside the band it falls in, such as `ssh_karin_quality`. JPL D-56407 reads zero as good, a value below 2³⁰ as suspect, one below 2³¹ as degraded, and any larger value as bad.

Near the coast, land in the radiometer's view contaminates its reading, whereas a weather model's correction for the water vapor agreed with the gauges as well and kept many more valid samples, although that study left out everything within 5 km of the coast, which is where every gauge sits[^gomezenri2026]. The two studies of the Severn Estuary read AVISO's Level 3 products, which AVISO builds from these heights, and applied none of those products' quality flags, one because applying them removed most of the measurements near the coast[^lichtman2025] and the other because fill values near the coast ruled them out[^rong2026].

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>
