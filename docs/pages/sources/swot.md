# The Satellite Passes

Each time the Surface Water and Ocean Topography (*SWOT*) satellite passes over the Gulf of Maine, it measures the height of the sea across two wide swaths either side of its track, and wherever a swath reaches a gauge, the pass is a second reading of the water that gauge records. This page sets out which passes ***Tidemark*** keeps, what it keeps of each, and the one table the samples near the gauges become, whereas [Gauges and Gaps](coverage.md) names the gauges those samples are set beside.

## The Passes Kept

The passes come from PO.DAAC's [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://doi.org/10.5067/SWOT-SSH-D) product, Version D, and the fetch reads the Expert file of the four the archive publishes for every pass, since it carries every variable the Basic and WindWave files hold beside the terms of each correction. It takes every pass whose footprint crosses a box drawn around the 50 km reach of every gauge in the [station catalog](stations.md), a retired gauge included, so a retirement never changes which passes are kept, from the first pass the archive holds to the newest. The passes up to 2023-07-10 follow the daily orbit SWOT flew in its first months, only one of whose tracks reaches the gauges, and the passes from 2023-07-28 on follow the 21-day orbit [The Satellite’s Reading](../related-work/satellite.md) describes.

The 50 km is the setting `reach-m` in the `[tool.tidemark]` table of `pyproject.toml`, the radius Vega-Gimenez and colleagues chose after testing radii out to 100 km, since their differences from the gauges were smallest between 40 and 60 km in a comparison that removed the tide from both series and estimated no datum[^vegagimenez2025]. The search radius `radius-m` can be no wider.

The archive can list several files for one pass, since it leaves the earlier file listed whenever it reprocesses the mission's data or produces a file again, so the fetch keeps one under the rules the [SWOT Science Data Products User Handbook](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) and the [release note for Version D](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/SWOT_VersionD_KaRIn_Products_Release_Note_20250423b.pdf) set out:

1. The file of the latest major version of the product
2. The reprocessed file over the one forward processing made shortly after the pass, where both exist
3. The file of the latest minor version
4. The file made most recently, which the handbook numbers with its product counter

## The Part Each Pass Keeps

A pass is half an orbit, running from the far south of the satellite's track to the far north or back, so only a sliver of it lies near Maine. The fetch asks PO.DAAC's [OPeNDAP](https://podaac.jpl.nasa.gov/OPeNDAP-in-the-Cloud) service for that sliver alone, meaning every variable on the run of lines across the two swaths that crosses the box, about a megabyte a pass against about 34 MB for the whole pass, with each value exactly as the product stores it, so the part kept reads back to the same numbers as the whole pass, the variables the samples table leaves out included.

- The lines crossing the box are found once for each track, meaning one pass number on one orbit, from the latitude and longitude of every pixel on every line of one pass along it, since a swath crosses the box's edges at a slant. Every pass along a track crosses the box on the same lines, because the product samples each pass on a geographically fixed grid whose boundaries the reference orbit's track defines, as the [SWOT Science Data Products User Handbook](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) sets out. The daily orbit and the 21-day orbit number their passes on schemes of their own, so a pass number names a track only beside its orbit.
- Each part is the response the service writes for those lines, a NetCDF-4 file holding every variable the pass's [DAP4](https://opendap.github.io/dap4-specification/DAP4.html) metadata response names and every global attribute the whole pass carries, beside a `history` the service extends with a line naming the request and a few attributes it adds, such as `history_json`, with each variable compressed by deflate as one chunk. The service answers one run of lines a request, so a part holds the run from the first line crossing the box to the last.
- A pass whose record names no address on the service, or one the service answers with a 404, downloads whole from PO.DAAC's archive instead and is cut to the same run of lines, so a directory holding parts of both kinds writes the same samples table.
- A pass the archive lists over the box on a track with no line crossing it is kept as a file holding no line, cut from the pass's first line, so the next fetch does not request it again.
- The passes land in `data/swot/SWOT_L2_LR_SSH_D/Expert/`, one file per pass under the archive's name for it, beside a `manifest.json` recording the collection, the file, the reach, and the box. A gauge the catalog gains inside the box leaves that manifest as it was, so the next fetch requests nothing and writes the table again with the new gauge's samples, whereas a gauge outside it widens the box, which, like a change of reach, empties the directory, so the next fetch requests every pass again.
- A pass the archive has since made a newer file of loses the part kept from its older file, so no pass is read twice.

## Fetching the Passes

`mise run data:fetch:swot` lists the passes through [NASA Earthdata](https://search.earthdata.nasa.gov/), requests each pass the directory does not hold yet from the OPeNDAP service, 64 requests at once, checks or cuts each on a processor core of its own as it lands, and then writes the samples table beside them. It logs in with the login `mise run data:login` saved, or asks for one at a terminal where none is saved, as [From a Fresh Clone](../reproduce/clone.md) sets out, and each request carries that login's token through a session its thread holds, which keeps the cookies the service sets once it has checked the token.

- A rerun requests only the passes published since and any whose request failed, then writes the table again from every pass the directory holds.
- A pass that fails leaves the others in place, and the fetch names how many failed and exits 1. A response cut short, or one holding another number of lines than the request named, fails its pass and leaves no part behind.
- A request the service never answers, or one it answers with a 429, 502, 503, or 504, is tried again up to three times, waiting longer each time, whereas the 500 the service answers a refused login with fails its pass at once.
- The default of 64 requests at once fits the 256 files a stock macOS allows a process to hold open, since each request holds a connection and the file it writes, and the rest of the fetch holds fewer than 128. `mise run data:fetch:swot -- --threads 256` changes the count, and the fetch raises its own limit on open files wherever a larger count needs it.

## The Samples Table

`samples.parquet` holds one row per sample within reach of a gauge across every pass, each column named as JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (*JPL D-56407*) names the variable it holds. A line the product filled with nothing carries neither an instant nor a height, so its samples are left out.

- Where and when a sample was measured, meaning `latitude`, `longitude` from -180 to 180 degrees, and `time` in UTC, beside the pass's `cycle_number` and `pass_number` and its `crid`, the identifier naming the software and inputs that produced it
- The two heights above the WGS 84 ellipsoid, `ssh_karin`, corrected for water vapor by the satellite's radiometer, and `ssh_karin_2`, corrected for it by a weather model, each with its own correction for the effect of waves on the radar, beside `ssh_karin_uncert`, the random error either carries, and the ellipsoid's `ellipsoid_semi_major_axis` and `ellipsoid_flattening` as each file records them
- The corrections a comparison removes or adds back, which are the ocean tide `ocean_tide_fes`, the load tide `load_tide_fes`, whose short-period part the ocean tide already includes, the pole, solid Earth, and internal tides, the sea's response to air pressure and wind `dac`, the mean sea surface, and the crossover correction `height_cor_xover`, which the product computes but adds to no height
- The conditions a sample was measured in, covering `cross_track_distance` from the satellite's track, `distance_to_coast`, the wave height `swh_karin`, and the flags for rain, ice, and the kind of surface beneath the sample, each read as the name the product gives its code

Each height's quality flag is a set of bits naming what lowered the quality rather than the quality itself, so the table keeps its integer, such as `ssh_karin_qual`, beside the band it falls in, such as `ssh_karin_quality`. JPL D-56407 reads zero as good, a value below 2³⁰ as suspect, one below 2³¹ as degraded, and any larger value as bad.

Near the coast, land in the radiometer's view contaminates its reading, whereas a weather model's water vapor correction agreed with the gauges as well and kept many more valid samples, in a study that left out everything within 5 km of the coast, where every gauge sits[^gomezenri2026]. The two studies of the Severn Estuary read AVISO's Level 3 products, which AVISO builds from these heights, and applied none of their quality flags, one because the flags removed most of the measurements near the coast[^lichtman2025] and the other because fill values there ruled them out[^rong2026].

[^vegagimenez2025]: Vega-Gimenez et al. 2025. "Expanding the Coastal Observation Frontier: SWOT Reveals the Spatial Footprint of Storm Surges." *Geophysical Research Letters* 52(24): e2025GL117299. <https://doi.org/10.1029/2025GL117299>

[^gomezenri2026]: Gómez-Enri et al. 2026. "Validation of the Surface Water and Ocean Topography (SWOT) KaRIn Sea Level Data." *IEEE Transactions on Geoscience and Remote Sensing* 64: 4205911. <https://doi.org/10.1109/TGRS.2026.3679467>

[^lichtman2025]: Lichtman et al. 2025. "Evaluating Water Levels From the Surface Water and Ocean Topography (SWOT) Mission in a Hyper-Tidal Coastal and Estuarine Environment." *Earth and Space Science* 12(7): e2024EA004104. <https://doi.org/10.1029/2024EA004104>

[^rong2026]: Rong et al. 2026. "Evaluating SWOT in the Coastal Zone: Comparisons With Tide Gauge and Airborne LiDAR in the Bristol Channel and Severn Estuary, UK." *Geophysical Research Letters* 53(2): e2025GL116590. <https://doi.org/10.1029/2025GL116590>
