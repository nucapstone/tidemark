# The Satellite Passes

Each time the Surface Water and Ocean Topography (*SWOT*) satellite passes over the Gulf of Maine, it measures the height of the sea across two wide swaths either side of its track, and wherever a swath reaches a gauge, the pass is a second reading of the water that gauge records. Where [The Gauge Series](series.md) follows the gauge's side of the comparison, this page follows the satellite's, from the archives publishing each pass, through the fetch and the files a clone keeps, to each product's table of the samples near the gauges.

## The Passes Kept

The passes come from PO.DAAC's [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://doi.org/10.5067/SWOT-SSH-D) product, Version D[^swot2025], and the fetch reads two of the four files the archive publishes for each pass. The Expert file, on a 2 km grid, carries every variable of the Basic and WindWave files beside the terms of each correction, whereas the Unsmoothed file, on a grid of about 250 meters, keeps the heights KaRIn measures before they are smoothed onto the coarser grid. Beside them, the fetch reads AVISO's [Level 3 Unsmoothed](https://doi.org/10.24400/527896/A01-2024.003) product, which AVISO [builds from the same Level 2 heights](#level-3-s-differences).

The Expert file takes every pass, from the first the archive holds to the newest, whose footprint crosses a box drawn around the 50 km reach of every gauge in the [station catalog](stations.md), a retired gauge included, so a retirement never changes which passes are kept. That reach is the [setting](../methods/graph.md#every-setting-declared-once) `reach-m`, and the two products on the 250 meter grid keep their samples within the same 50 km under `unsmoothed-reach-m`, both chosen from the radii [The Moving Water](../studies/water.md#its-measured-size) reports. That grid holds 64 times as many samples as the 2 km one over the same water, so a 50 km reach keeps about 211,000 Unsmoothed samples of a pass on cycle 52 and a table of more than 100 million rows over the mission, which the fetch [writes one pass at a time](#fetching-the-passes). The search radius `radius-m` can be no wider than either reach.

| **Product** | **Served By** | **Grid** | **Reach** | **A Part** |
|---|---|---|---|---|
| Level 2 Expert | *PO.DAAC's OPeNDAP service* | 2 km | 50 km | *About 0.2 MB* |
| Level 2 Unsmoothed | *PO.DAAC's OPeNDAP service* | 250 m | 50 km | *About 3.7 MB* |
| Level 3 Unsmoothed | *AVISO's DAP2 service* | 250 m | 50 km | *About 2.2 MB* |

The passes up to 2023-07-10 follow the daily orbit SWOT flew in its first months, only one of whose tracks reaches the gauges, and those from 2023-07-28 on follow the 21-day orbit [The Satellite’s Reading](../studies/satellite.md) describes. Each orbit numbers its passes on its own scheme, so a pass number names a track only beside its orbit, and the mission's user handbook tells the two apart by cycle, the 21-day orbit running from cycle 1 to 399 and the daily orbit from 400 to 578.

### One File per Pass

The archive can list several files for one pass, since it leaves the earlier file listed whenever it reprocesses the mission's data or produces a file again, so the fetch keeps one under the rules of the [SWOT Science Data Products User Handbook](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/D-109532_SWOT_UserHandbook_RevA_20250311_sig-final.pdf) and the [release note for Version D](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/SWOT_VersionD_KaRIn_Products_Release_Note_20250423b.pdf):

1. The file of the latest major version of the product
2. The reprocessed file over the one forward processing made shortly after the pass, where both exist
3. The file of the latest minor version
4. The file made most recently, which the handbook numbers with its product counter

## The Part Kept

A pass is half an orbit, running from the far south of the satellite's track to the far north or back, so only a sliver of it lies near Maine. The fetch asks PO.DAAC's [OPeNDAP](https://podaac.jpl.nasa.gov/OPeNDAP-in-the-Cloud) service for that sliver alone, meaning the variables the samples table and [The Pass Schedule](../methods/schedule.md) read, on the run of lines crossing the box and the run of pixels of each swath within reach of a gauge, with each value exactly as the product stores it, so the part reads back to the same numbers as the whole pass. An Expert part runs to about 0.2 MB, against about 34 MB for the whole pass.

### Finding the Window

- The lines crossing the box and the pixels within reach are found once per track, meaning one pass number on one orbit, from the latitude and longitude of every pixel on every line of one pass along it, since a swath crosses the box's edges at a slant. Every pass along a track crosses the box on the same lines, because the product samples each pass on a geographically fixed grid bounded by the reference orbit's track, as the handbook describes.
- The Unsmoothed file's grid is not fixed, since JPL D-56407 ties it to KaRIn's timing and the spacecraft's ephemeris, which vary from pass to pass, and leaves out the gaps at a granule's ends, so the line crossing one place shifts from cycle to cycle, by a few lines on most tracks and by 247 lines, about 62 km, between cycles 52 and 53 of pass 285. Its window is therefore found for each pass, from the latitude and longitude of every eighth pixel on every eighth line, 2 km apart as on the coarser grid, reaching one stride of eight before the first line and pixel within 52 km of a gauge and one past the last, so no sample within reach falls between two positions read.
- An Unsmoothed window holds only the lines with a sample within reach, whereas an Expert part keeps every line crossing the box, since the pass schedule reads the nadir track across the whole box from the Expert file. The Unsmoothed file holds each half swath in its own group, `left` and `right`, and a request slices each group's lines and pixels before naming any variable, the one order the service accepts.

### The Parts on Disk

- Each part is the NetCDF-4 file the service writes for the window, holding each variable the tables read that the pass's [DAP4](https://opendap.github.io/dap4-specification/DAP4.html) metadata response names and every global attribute of the whole pass, beside a `history` the service extends with a line naming the request and a few attributes it adds, such as `history_json`, each variable compressed by deflate. The service answers one run of lines and one of pixels per group in a request, so a part holds each run from its first line or pixel to its last.
- A pass whose record names no address on the service, or that the service answers with a 404, downloads whole from PO.DAAC's archive instead and is cut to the same window and variables, so a directory holding parts of both kinds writes the same samples table. With any of the three logins, the fetch reads the pass from `archive.swot.podaac.earthdata.nasa.gov` through one redirect, which the `Authorization` header does not survive and need not, since only the first request authorizes.
- A pass listed over the box on a track with no line crossing it is kept as a file holding no line, cut from the pass's first line, so the next fetch skips it.
- The passes land beside their file's samples table, whose path under `data/swot/` heads it in [The Samples Table](#the-samples-table), one file per pass under the archive's name for it, with a `manifest.json` recording the collection, the file, the reach, the box, and the variables each part keeps. A gauge the catalog gains inside the box leaves that manifest as it was, so the next fetch requests nothing and writes the table again with the new gauge's samples. A gauge outside the box widens it, which empties the directory once the fetch starts, as a change of reach or a table reading another variable does, so the next fetch requests every pass again.
- A pass with a newer file in the archive loses the part kept from its older one, so no pass is read twice, and the fetch records the newer file in place of the older one, as [The Weekly Release](index.md#the-weekly-release) sets out.

## Fetching the Passes

[`mise run data:fetch:swot`](../reproduce/tasks.md#data) lists the Expert and then the Unsmoothed passes through [NASA Earthdata](https://search.earthdata.nasa.gov/), requests each pass the directory lacks from the OPeNDAP service, every pass at once, checks or cuts each on its own processor core as it lands, and then writes each file's samples table beside its passes. It reads each pass into its own file under `.partial` and streams those files in the order of their names into `samples.parquet`, so no process holds more than one pass's samples in memory, which held the 111 million Unsmoothed samples within 50 km of the parts of a 10 km fetch to 2 GB of memory. `mise run data:fetch:swot l3` fetches the [Level 3 passes](#fetching-level-3-passes) alone, and `mise run data:fetch:swot l2 l3` fetches all three in that order.

The fetch logs in from any of the three places [Save the Earthdata Login](../reproduce/clone.md#save-the-earthdata-login) names. Each request goes through its thread's session, which sends the login's token as a bearer token and keeps the cookies the service sets once it has checked the token, and the OPeNDAP service accepts that token without a redirect, as OPeNDAP's guide to [authenticating with an Earthdata Login token](https://opendap.github.io/documentation/tutorials/ClientAuthenticationWithEDLTokens.html) sets out.

- A rerun requests only the passes published since and any whose request failed, then writes the table again from every pass the directory holds.
- An option of [`tidemark fetch swot`](../reproduce/commands.md#tidemark-fetch-swot) seeds nothing and requests every pass of each file again, replacing every part held.
- A pass that fails leaves the others in place, and a response still cut short once the service is asked again, or holding another number of lines than the request named, fails its pass and leaves no part behind.
- A request either service never answers, or answers with a 429, 502, 503, or 504, is sent again once that service reopens, at the pace its refusals set, as [The CO-OPS Throttle](series.md#the-co-ops-throttle) sets out for every source, whereas the 500 PO.DAAC's service answers a refused login with fails its pass at once. A pass downloaded whole from PO.DAAC's archive goes through `earthaccess`, which tries each file up to three times itself.

### Seeding From a Release

Each weekly release carries one tar of each file's directory, the two Level 2 files and the Level 3 file, holding its passes and its `manifest.json` but not its samples table, which every fetch writes again from the passes, as [The Weekly Release](index.md#the-weekly-release) sets out. The three come to about 3.5 GB, most of it the Unsmoothed tar, which takes two pieces.

- Where a file's directory holds nothing yet or records the same fetch and lacks a pass that began before the newest release carrying that file's tar was published, the fetch first moves in the part that file's tar holds of it, so a fresh clone requests only the passes the release lacks.
- The seed downloads the tar, or each of its pieces once the one before is read, checks each against the SHA-256 digest GitHub lists for it, and names how many passes it seeded from which release.
- The Level 3 seed reads the release alone and needs no AVISO+ login, so a clone holding none still takes every Level 3 pass the release carries, whereas a pass the release lacks takes the login [Fetching Level 3 Passes](#fetching-level-3-passes) names.

### Fetching Level 3 Passes

AVISO serves the Level 3 product from its [THREDDS server](https://tds-odatis.aviso.altimetry.fr/thredds/catalog/dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/catalog.html), whose catalog lists every file without a login, and `mise run data:fetch:swot l3` lists from it every pass of the 21-day orbit on a track whose swath covers a gauge in [The Pass Schedule](../methods/schedule.md). Where the catalog holds a pass under `forward` as well as `reproc`, the fetch takes the `reproc` file, since the handbook calibrates the reprocessed file from the delayed-time nadir products. It reads each pass's description from the server's DAP2 service, then, in one request, the position of every eighth pixel on every eighth line, the [2 km stride](#finding-the-window) a Level 2 Unsmoothed window reads, and in a second every variable the table reads on the lines and pixels within reach of a gauge, reaching one stride past the positions within reach widened by 2 km, so no sample within reach is left out.

- The server delivers in proportion to the requests in flight, from 0.23 MB a second for one to 7.7 MB for 64, so the fetch requests every pass at once unless an option of [`tidemark fetch swot`](../reproduce/commands.md#tidemark-fetch-swot) caps the count, under the login [`mise run data:login:aviso`](../reproduce/clone.md#save-the-aviso-login) saves.
- Every request goes through a session the fetch holds over HTTPS alone, with pydap reading each answer, since pydap's own client retries a failed connection over plain HTTP, which would send the login unencrypted.
- Each part keeps the variables the samples table reads as the product stores them, compressed with deflate as the product's own files are, and is written under `.partial` before it lands beside the Level 3 samples table, whose path heads it in [The Samples Table](#the-samples-table), so a fetch stopped partway leaves nothing behind.
- A part whose file the catalog no longer lists is removed, as a Level 2 part is once the archive makes a newer file of its pass.
- Each part keeps the `temporality` its file carries, `reproc` or `forward`, which the samples table reads into a column of its own. A part reading `forward` is requested again once the catalog lists its pass under `reproc`, since a file's name carries no directory, and the fetch records the replacement, as [The Weekly Release](index.md#the-weekly-release) sets out. The Level 3 file's `manifest.json` records the global attributes each part keeps beside its variables, so a directory of parts kept without `temporality` is emptied once the fetch starts and fetched again, and a release whose parts lack it seeds nothing.

### The AVISO License

The [AVISO License](https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf) lets anyone use and share the product and what is made from it, provided the source is credited, but forbids sharing the original, unmodified files through a platform meant for onward mass distribution, such as a web portal, a public API, or a cloud store, without the written authorization of CNES, a condition that does not reach a product modified from them (*§3.2*).

- Each part holds only the lines and the pixels of a pass within reach of a gauge and the variables the table reads, which the project reads as a Value-Added Product, modified from the product while keeping its data structure (*§1c*).
- [`mise run gha:roll`](../reproduce/tasks.md#github-actions) therefore packs the parts into each weekly release, never a file as AVISO serves it, beneath a `CREDITS.md` naming AVISO as the producer and CNES as the licensor, the product's citation and DOI, the license, and a statement that the data were modified (*§3.1*), beside §3.2 itself.
- A figure or a statistic computed from the Level 3 parts is published credited the same way, through the product's entry in `docs/references.bib`[^aviso2024], implying no endorsement by either (*§2.6*).

### The Local Machine

- The fetch lists every file before it requests any pass, and where the passes still missing come to a gigabyte or more, it names each file's passes, their size, and the time they take before asking whether to go on, which an option of [`tidemark fetch swot`](../reproduce/commands.md#tidemark-fetch-swot) answers ahead of time for a fetch with no terminal to ask at. Apart from the passes the seed moves in, nothing under `data/` changes before the answer, so an answer of no leaves in place a directory a change of reach would empty. A fetch of all three from nothing downloads about 9.4 GB, about 0.2 GB of Expert passes, 2.9 GB of Unsmoothed ones, and 6.3 GB of Level 3 ones, estimated from every Expert pass's window and the bytes a sample of each response takes, and holds about 10 GB under `data/` once the tables are written.
- The fetch refuses to write into a folder a file provider such as iCloud Drive syncs, as `~/Documents` and `~/Desktop` are on a Mac that syncs them, since the sync would upload every pass. macOS marks such a folder with the attribute `com.apple.file-provider-domain-id`, and the fetch writes once a folder between it and `data/` carries `com.apple.fileprovider.ignore#P`, the attribute leaving a folder out of the sync, which `xattr -w com.apple.fileprovider.ignore#P 1 <clone>/data` sets on the data folder.
- Each request, to PO.DAAC's service or AVISO's, holds a connection and the file it writes, beside the fewer than 128 files the rest of the fetch holds, so the fetch raises its own limit on open files to fit every request it sends, past the 256 a stock macOS lets a process hold open, as far as the system's hard limit allows. An option of [`tidemark fetch swot`](../reproduce/commands.md#tidemark-fetch-swot) caps the requests in flight instead, such as to measure a service at one count.

## The Samples Table

Each file's `samples.parquet` holds one row per sample within reach of a gauge across every pass, each column of a Level 2 table named as JPL's [product description](https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-docs/web-misc/swot_mission_docs/pdd/D-56407_SWOT_Product_Description_L2_LR_SSH_20250224a_RevC_clean_sig.pdf) (*JPL D-56407*) names its variable. A Level 2 table keeps both heights of the sea surface the product gives above the WGS 84 ellipsoid, which differ in how each corrects for the water vapor between the satellite and the sea and for the effect of waves on the radar, and each correction a comparison removes from a height or adds back takes its own column. A line the product filled with nothing carries neither an instant nor a height, so its samples are left out.

JPL D-56407 gives the Unsmoothed file none of the correction terms, so each Unsmoothed sample takes the ocean, load, pole, solid Earth, and internal tides, `dac`, the mean sea surface, and `distance_to_coast` from the Expert sample of the same pass whose 2 km pixel holds it, meaning the one on the Expert line measured nearest in time and, along that line, nearest across the track. On cycle 52, pass 7, the terms taken this way add up over open ocean to the file's own `ssh_karin_2` less `ssha_karin_2` with a median difference of 0.2 cm and an interquartile range of 2.4 cm. Over land and continental water the two differ by about 30 cm, because JPL D-56407 computes the anomaly there against the geoid rather than the mean sea surface, with only the load parts of the ocean and pole tides and neither the internal tide nor `dac`, whereas the Expert columns hold each term as computed for the ocean.

Each height's quality flag is a set of bits naming what lowered the quality rather than the quality itself, so the table keeps its integer, such as `ssh_karin_qual`, beside the band it falls in, such as `ssh_karin_quality`, whereas the rain, ice, and surface-type flags keep the name the product gives each code. [`mise run docs:render`](../reproduce/tasks.md#docs) writes each band's flag values below from `Quality`, where the package declares them as JPL D-56407 reads them.

<!-- tidemark-bands -->

| **Band** | **Flag Values** |
|---|---|
| `good` | *A flag of 0, the band the mission's user handbook, JPL D-109532, names as the one a reader would normally use* |
| `suspect` | *A flag from 1 up to 2³⁰ − 1, which JPL D-56407 reads as suspect* |
| `degraded` | *A flag from 2³⁰ up to 2³¹ − 1, which JPL D-56407 reads as degraded* |
| `bad` | *A flag of 2³¹ or more, which JPL D-56407 reads as bad* |

<!-- /tidemark-bands -->

[Workarounds in the Studies](../studies/satellite.md#workarounds-in-the-studies) names which of the two heights and which quality flags the coastal studies kept, and [`mise run docs:render`](../reproduce/tasks.md#docs) writes each table's columns below, under the file holding it, from the schema it is checked against.

<!-- tidemark-tables-passes -->

### `SWOT_L2_LR_SSH_D/Expert/samples.parquet`

The samples table of the Expert file, one row per sample on its 2 km grid, holding where and when each sample was measured, its two heights, and their quality beside the terms of each correction the product applies to an anomaly, the flags of rain and ice, and the significant wave height.

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `pass_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `ancillary_surface_classification_flag` | *The surface type a map built from MODIS and GlobCover gives the sample* |
| `crid` | *The composite release identifier naming the processing software and inputs that produced the pass* |
| `cross_track_distance` | *The distance in meters from the satellite's nadir track, negative on its left side* |
| `ellipsoid_flattening` | *The flattening of the ellipsoid every height is measured above* |
| `ellipsoid_semi_major_axis` | *The equatorial radius in meters of the ellipsoid every height is measured above* |
| `height_cor_xover` | *The crossover correction in meters, which the product computes and adds to no height* |
| `height_cor_xover_qual` | *The quality of the crossover correction* |
| `latitude` | *Where the sample sits in degrees north* |
| `longitude` | *Where the sample sits in degrees east, from -180 to 180* |
| `ssh_karin` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by the radiometer and for the sea state bias by the product's first correction* |
| `ssh_karin_2` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by a weather model and for the sea state bias by the product's second correction* |
| `ssh_karin_2_qual` | *The bit mask naming what lowered the quality of `ssh_karin_2`* |
| `ssh_karin_2_quality` | *The quality band `ssh_karin_2_qual` falls in* |
| `ssh_karin_qual` | *The bit mask naming what lowered the quality of `ssh_karin`* |
| `ssh_karin_quality` | *The quality band `ssh_karin_qual` falls in* |
| `ssh_karin_uncert` | *The one-sigma random error in meters of either sea surface height* |
| `time` | *The instant the sample was measured at, in UTC* |
| `dac` | *The dynamic atmospheric correction in meters, the sea surface's response to air pressure and wind* |
| `distance_to_coast` | *The distance in meters along the surface to the nearest coast* |
| `dynamic_ice_flag` | *Whether ice is likely at the sample* |
| `internal_tide_hret` | *The coherent internal tide in meters* |
| `load_tide_fes` | *The load tide in meters, whose short-period part `ocean_tide_fes` already includes* |
| `mean_sea_surface_cnescls` | *The mean sea surface in meters above the ellipsoid* |
| `ocean_tide_fes` | *The ocean tide in meters, including the short-period load tide and the long-period equilibrium tide* |
| `ocean_tide_non_eq` | *The long-period tide in meters that the equilibrium tide leaves out* |
| `pole_tide` | *The pole tide in meters* |
| `rain_flag` | *Whether rain is likely at the sample* |
| `solid_earth_tide` | *The solid Earth tide in meters* |
| `swh_karin` | *The significant wave height in meters* |
| `swh_karin_qual` | *The bit mask naming what lowered the quality of `swh_karin`* |
| `swh_karin_quality` | *The quality band `swh_karin_qual` falls in* |

### `SWOT_L2_LR_SSH_D/Unsmoothed/samples.parquet`

The samples table of the Unsmoothed file, one row per sample on its grid of 250 meters, holding where and when each sample was measured, its two heights, and their quality across both half swaths, beside the anomaly the file computes from `ssh_karin_2` and its flag.

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `pass_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `ancillary_surface_classification_flag` | *The surface type a map built from MODIS and GlobCover gives the sample* |
| `crid` | *The composite release identifier naming the processing software and inputs that produced the pass* |
| `cross_track_distance` | *The distance in meters from the satellite's nadir track, negative on its left side* |
| `ellipsoid_flattening` | *The flattening of the ellipsoid every height is measured above* |
| `ellipsoid_semi_major_axis` | *The equatorial radius in meters of the ellipsoid every height is measured above* |
| `height_cor_xover` | *The crossover correction in meters, which the product computes and adds to no height* |
| `height_cor_xover_qual` | *The quality of the crossover correction* |
| `latitude` | *Where the sample sits in degrees north* |
| `longitude` | *Where the sample sits in degrees east, from -180 to 180* |
| `ssh_karin` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by the radiometer and for the sea state bias by the product's first correction* |
| `ssh_karin_2` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by a weather model and for the sea state bias by the product's second correction* |
| `ssh_karin_2_qual` | *The bit mask naming what lowered the quality of `ssh_karin_2`* |
| `ssh_karin_2_quality` | *The quality band `ssh_karin_2_qual` falls in* |
| `ssh_karin_qual` | *The bit mask naming what lowered the quality of `ssh_karin`* |
| `ssh_karin_quality` | *The quality band `ssh_karin_qual` falls in* |
| `ssh_karin_uncert` | *The one-sigma random error in meters of either sea surface height* |
| `time` | *The instant the sample was measured at, in UTC* |
| `dac` | *The dynamic atmospheric correction in meters, the sea surface's response to air pressure and wind* |
| `distance_to_coast` | *The distance in meters along the surface to the nearest coast* |
| `internal_tide_hret` | *The coherent internal tide in meters* |
| `load_tide_fes` | *The load tide in meters, whose short-period part `ocean_tide_fes` already includes* |
| `mean_sea_surface_cnescls` | *The mean sea surface in meters above the ellipsoid* |
| `ocean_tide_fes` | *The ocean tide in meters, including the short-period load tide and the long-period equilibrium tide* |
| `ocean_tide_non_eq` | *The long-period tide in meters that the equilibrium tide leaves out* |
| `pole_tide` | *The pole tide in meters* |
| `solid_earth_tide` | *The solid Earth tide in meters* |
| `ssha_karin_2` | *The sea surface height anomaly in meters, `ssh_karin_2` less the mean sea surface and every correction the product applies* |
| `ssha_karin_2_qual` | *The bit mask naming what lowered the quality of `ssha_karin_2`* |
| `ssha_karin_2_quality` | *The quality band `ssha_karin_2_qual` falls in* |

### `SWOT_L3_LR_SSH/Unsmoothed/samples.parquet`

The Level 3 samples table, one row per sample of AVISO's Unsmoothed product within reach of a gauge, across every pass a fetch kept, each column named as the DUACS Level 3 handbook names the variable it holds.

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `pass_number` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `calibration` | *The calibration in meters against the nadir altimeters, already applied to `ssha_unfiltered`, which `ssha_unfiltered - calibration` undoes* |
| `cross_track_distance` | *The distance in kilometers from the satellite's nadir track, negative on its left side* |
| `dac` | *The dynamic atmospheric correction in meters, already removed from `ssha_unfiltered`* |
| `internal_tide` | *The coherent internal tide in meters, already removed* |
| `latitude` | *Where the sample sits in degrees north* |
| `longitude` | *Where the sample sits in degrees east, from -180 to 180* |
| `mss` | *The mean sea surface in meters above the ellipsoid* |
| `ocean_tide` | *The geocentric ocean tide in meters, the ocean tide and its load tide summed, already removed* |
| `product_version` | *The version of the Level 3 product the pass was read from* |
| `quality_flag` | *The name the product gives the sample's quality value* |
| `ssha_unfiltered` | *The sea surface height anomaly in meters, calibrated and edited and with every correction applied* |
| `temporality` | *The directory AVISO serves the pass's file from, `reproc` for a file calibrated from the delayed-time nadir products and `forward` for one calibrated from the near-real-time ones* |
| `time` | *The instant the sample was measured at, in UTC* |

<!-- /tidemark-tables-passes -->

## Level 3's Differences

AVISO builds its Level 3 product from the same Level 2 low rate product, applying the corrections to one sea surface height anomaly, calibrating each pass against the nadir altimeters, and reducing each pixel's flags to a single value, so a row of the Level 3 table differs from a row of the Level 2 samples in the ways below. Each difference comes from the [DUACS Level 3 handbook](https://www.aviso.altimetry.fr/fileadmin/documents/data/tools/handbook_duacs_SWOT_L3.pdf) for version 3.0 of the product, which also lists the product's known limitations near a coast.

| **Difference** | **In the Level 2 Samples** | **In the Level 3 Files** |
|---|---|---|
| The corrections | *Each a column of its own beside the two heights above the ellipsoid* | *Applied to `ssha_unfiltered`, with the ocean tide, `dac`, and the internal tide each kept as a variable a reader adds back* |
| The ocean tide | *`ocean_tide_fes`, which already includes the short-period load tide and the long-period equilibrium tide, beside `ocean_tide_non_eq` and `load_tide_fes`* | *`ocean_tide`, the geocentric sum of the ocean tide and its load tide, with the equilibrium and non-equilibrium long-period tides included* |
| The water vapor | *The radiometer's in `ssh_karin`, a weather model's in `ssh_karin_2`* | *A weather model's, the only one applied* |
| The mean sea surface | *`mean_sea_surface_cnescls`* | *`mss`, a beta of the CNES_CLS_2025 surface, which the handbook states is not optimized for coastal areas* |
| The systematic error | *`height_cor_xover`, added to no height* | *`calibration`, the phase screen and the cross-calibration against the nadir altimeters, already applied to the anomaly* |
| The quality | *Each height's bits, such as `ssh_karin_2_qual`* | *`quality_flag`, one value per pixel that is 0 where the pixel is valid, 3 on an eclipse transition the edited anomaly keeps, and otherwise names why it was rejected, where the handbook recommends keeping 0 through 3* |
| The Level 2 processing | *Version D for every pass* | *Version C up to cycle 32, pass 223, and Version D after it* |

## The Nadir Tracks

Every Expert pass also carries, for each line across its swaths, the point directly beneath the satellite, the direction it was flying, and the instant the line was measured. The analysis's `tracks` step reads that track out of every Expert part the fetch kept on each run, and [Distance Across the Swath](../methods/schedule.md#distance-across-the-swath) measures how far each gauge sits from it. The pass schedule also ships each pass's ground track near a gauge as [`ground_tracks.parquet`](../methods/schedule.md#ground-tracks-parquet). [`mise run docs:render`](../reproduce/tasks.md#docs) writes the track's columns below from `TrackSchema`.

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

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^aviso2024]: AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>. "The SWOT L3_LR_SSH product, derived from the L2 SWOT KaRIn low rate ocean data products (NASA/JPL and CNES), is produced and made freely available by AVISO and DUACS teams as part of the DESMOS Science Team project." CNES licenses the product under the AVISO License, <https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf>, and Tidemark modified it, keeping only the lines and the pixels of each pass within reach of a gauge and the variables its tables read.
