# The Satellite Passes

Each time the Surface Water and Ocean Topography (*SWOT*) satellite passes over the Gulf of Maine, it measures the height of the sea across two wide swaths either side of its track, and wherever a swath reaches a gauge, the pass is a second reading of the water that gauge records. Where [The Gauge Series](series.md) follows the gauge's side of the comparison, this page follows the satellite's, from the archive that publishes each pass, through the fetch and the files a clone keeps, to the table its samples near the gauges become.

## The Passes Kept

The passes come from PO.DAAC's [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://doi.org/10.5067/SWOT-SSH-D) product, Version D, and the fetch reads the Expert file of the four the archive publishes for every pass, since it carries every variable the Basic and WindWave files hold beside the terms of each correction. It takes every pass whose footprint crosses a box drawn around the 50 km reach of every gauge in the [station catalog](stations.md), a retired gauge included, so a retirement never changes which passes are kept, from the first pass the archive holds to the newest. That reach is the [setting](../methods/graph.md#every-setting-declared-once) `reach-m`, chosen from the radii [The Moving Water](../studies/water.md#its-measured-size) sets out, and the search radius `radius-m` can be no wider.

The passes up to 2023-07-10 follow the daily orbit SWOT flew in its first months, only one of whose tracks reaches the gauges, and the passes from 2023-07-28 on follow the 21-day orbit [The Satellite’s Reading](../studies/satellite.md) describes. The two orbits number their passes on schemes of their own, so a pass number names a track only beside its orbit, and the mission's user handbook tells them apart by cycle, the 21-day orbit running from cycle 1 to 399 and the daily orbit from 400 to 578.

The archive can list several files for one pass, since it leaves the earlier file listed whenever it reprocesses the mission's data or produces a file again, so the fetch keeps one under the rules the [SWOT Science Data Products User Handbook](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) and the [release note for Version D](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/SWOT_VersionD_KaRIn_Products_Release_Note_20250423b.pdf) set out:

1. The file of the latest major version of the product
2. The reprocessed file over the one forward processing made shortly after the pass, where both exist
3. The file of the latest minor version
4. The file made most recently, which the handbook numbers with its product counter

## The Part Each Pass Keeps

A pass is half an orbit, running from the far south of the satellite's track to the far north or back, so only a sliver of it lies near Maine. The fetch asks PO.DAAC's [OPeNDAP](https://podaac.jpl.nasa.gov/OPeNDAP-in-the-Cloud) service for that sliver alone, meaning every variable on the run of lines across the two swaths that crosses the box, about a megabyte a pass against about 34 MB for the whole pass, with each value exactly as the product stores it, so the part kept reads back to the same numbers as the whole pass.

- The lines crossing the box are found once for each track, meaning one pass number on one orbit, from the latitude and longitude of every pixel on every line of one pass along it, since a swath crosses the box's edges at a slant. Every pass along a track crosses the box on the same lines, because the product samples each pass on a geographically fixed grid whose boundaries the reference orbit's track defines, as the handbook sets out.
- Each part is the NetCDF-4 file the service writes for those lines, holding every variable the pass's [DAP4](https://opendap.github.io/dap4-specification/DAP4.html) metadata response names and every global attribute the whole pass carries. The service answers one run of lines a request, so a part holds the run from the first line crossing the box to the last.
- A pass whose record names no address on the service, or one the service answers with a 404, downloads whole from PO.DAAC's archive instead and is cut to the same run of lines, so a directory holding parts of both kinds writes the same samples table.
- A pass the archive lists over the box on a track with no line crossing it is kept as a file holding no line, cut from the pass's first line, so the next fetch does not request it again.
- The passes land in `data/swot/SWOT_L2_LR_SSH_D/Expert/`, one file per pass under the archive's name for it, beside a `manifest.json` recording the collection, the file, the reach, and the box. A gauge the catalog gains inside the box leaves that manifest as it was, so the next fetch requests nothing and writes the table again with the new gauge's samples, whereas a gauge outside it widens the box, which, like a change of reach, empties the directory, so the next fetch requests every pass again.
- A pass the archive has since made a newer file of loses the part kept from its older file, so no pass is read twice.

## Fetching the Passes

[`mise run data:fetch:swot`](../reproduce/tasks.md#data) lists the passes through [NASA Earthdata](https://search.earthdata.nasa.gov/), requests each pass the directory does not hold yet from the OPeNDAP service, 64 requests at once, checks or cuts each on a processor core of its own as it lands, and then writes the samples table beside them. It logs in from any of the three places [Save the Earthdata Login](../reproduce/clone.md#save-the-earthdata-login) names. Each request goes through a session its thread holds, which sends that login's token as a bearer token the OPeNDAP service accepts without a redirect, as the OPeNDAP guide to [authenticating with an Earthdata Login token](https://opendap.github.io/documentation/tutorials/ClientAuthenticationWithEDLTokens.html) sets out, and keeps the cookies the service sets once it has checked the token.

- A rerun requests only the passes published since and any whose request failed, then writes the table again from every pass the directory holds.
- A pass that fails leaves the others in place, and a response cut short, or one holding another number of lines than the request named, fails its pass and leaves no part behind.
- A request the service never answers, or one it answers with a 429, 502, 503, or 504, is tried again up to three times, waiting longer each time, whereas the 500 the service answers a refused login with fails its pass at once.
- The default of 64 requests at once fits the 256 files a stock macOS allows a process to hold open, since each request holds a connection and the file it writes, and the rest of the fetch holds fewer than 128. [`tidemark fetch swot`](../reproduce/commands.md#tidemark-fetch-swot) takes the option that changes the count, and the fetch raises its own limit on open files wherever a larger count needs it.

## The Samples Table

`samples.parquet` holds one row per sample within reach of a gauge across every pass, each column named as JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (*JPL D-56407*) names the variable it holds. A line the product filled with nothing carries neither an instant nor a height, so its samples are left out. [Workarounds in the Studies](../studies/satellite.md#workarounds-in-the-studies) sets out which of the two heights and which quality flags the coastal studies kept, and [`mise run docs:render`](../reproduce/tasks.md#docs) writes the columns below from `SampleSchema`.

<!-- tidemark-tables-passes -->

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `pass_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `ancillary_surface_classification_flag` | *The surface type a map built from MODIS and GlobCover gives the sample* |
| `crid` | *The composite release identifier naming the processing software and inputs that produced the pass* |
| `cross_track_distance` | *The distance in meters from the satellite's nadir track, negative on its left side* |
| `dac` | *The dynamic atmospheric correction in meters, the sea surface's response to air pressure and wind* |
| `distance_to_coast` | *The distance in meters along the surface to the nearest coast* |
| `dynamic_ice_flag` | *Whether ice is likely at the sample* |
| `ellipsoid_flattening` | *The flattening of the ellipsoid every height is measured above* |
| `ellipsoid_semi_major_axis` | *The equatorial radius in meters of the ellipsoid every height is measured above* |
| `height_cor_xover` | *The crossover correction in meters, which the product computes and adds to no height* |
| `height_cor_xover_qual` | *The quality of the crossover correction* |
| `internal_tide_hret` | *The coherent internal tide in meters* |
| `latitude` | *Where the sample sits in degrees north* |
| `load_tide_fes` | *The load tide in meters, whose short-period part `ocean_tide_fes` already includes* |
| `longitude` | *Where the sample sits in degrees east, from -180 to 180* |
| `mean_sea_surface_cnescls` | *The mean sea surface in meters above the ellipsoid* |
| `ocean_tide_fes` | *The ocean tide in meters, including the short-period load tide and the long-period equilibrium tide* |
| `ocean_tide_non_eq` | *The long-period tide in meters that the equilibrium tide leaves out* |
| `pole_tide` | *The pole tide in meters* |
| `rain_flag` | *Whether rain is likely at the sample* |
| `solid_earth_tide` | *The solid Earth tide in meters* |
| `ssh_karin` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by the radiometer and for the sea state bias by the product's first correction* |
| `ssh_karin_2` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by a weather model and for the sea state bias by the product's second correction* |
| `ssh_karin_2_qual` | *The bit mask naming what lowered the quality of `ssh_karin_2`* |
| `ssh_karin_2_quality` | *The quality band `ssh_karin_2_qual` falls in* |
| `ssh_karin_qual` | *The bit mask naming what lowered the quality of `ssh_karin`* |
| `ssh_karin_quality` | *The quality band `ssh_karin_qual` falls in* |
| `ssh_karin_uncert` | *The one-sigma random error in meters of either sea surface height* |
| `swh_karin` | *The significant wave height in meters* |
| `swh_karin_qual` | *The bit mask naming what lowered the quality of `swh_karin`* |
| `swh_karin_quality` | *The quality band `swh_karin_qual` falls in* |
| `time` | *The instant the sample was measured at, in UTC* |

<!-- /tidemark-tables-passes -->

## The Nadir Tracks

Every pass also carries, for each line across its swaths, the point directly beneath the satellite, the direction it was flying, and the instant the line was measured. The analysis's `tracks` step reads that track out of every pass the fetch kept on each run rather than keeping a table of it, and [Where a Gauge Sits](../methods/schedule.md#where-a-gauge-sits) measures how far each gauge sits from it. `mise run docs:render` writes its columns below from `TrackSchema`.

<!-- tidemark-tables-tracks -->

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `pass_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `latitude_nadir` | *Where the point beneath the satellite sat in degrees north* |
| `longitude_nadir` | *Where the point beneath the satellite sat in degrees east, from -180 to 180* |
| `time` | *The instant the line was measured at, in UTC* |
| `time_coverage_start` | *The instant the pass's granule begins, in UTC, which is the instant the pass began wherever the granule holds the whole pass* |
| `velocity_heading` | *The direction the satellite flew over the ground, in degrees clockwise from true north* |

<!-- /tidemark-tables-tracks -->
