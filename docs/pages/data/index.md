# Data

A page in this section says where each kind of data the comparison reads comes from, how ***Tidemark*** fetches and keeps it, and what each column it keeps holds.

Each of the three lengths [The Unsurveyed Gauge](../background/network.md#the-height-from-orbit) adds up as $h + d = z$ comes from data of its own. The SWOT samples of the Level 2 files give the height of the sea surface above the WGS 84 ellipsoid, the satellite's reading of *h* before it is brought onto NAVD 88, whereas the [Level 3 samples](swot.md#level-3-s-differences) give its anomaly beside the terms that add back to it. Each gauge's series gives the water surface elevation above NAVD 88 its network publishes or, at a USGS gauge, works out from its gage height, or at Bar Harbor above [mean lower low water](series.md#a-noaa-station-s-reading), from which the distance *d* follows through the Hohonu dashboard's [flood thresholds](stations.md#the-surveyed-elevation). The station catalog keeps a column for *z*, the elevation a survey establishes for a sensor.

The table below names each kind of data the project keeps, the side of the comparison it serves, and how a clone comes to hold it, written from the declaration in `tidemark.docs.holdings` by [`mise run docs:render`](../reproduce/tasks.md#docs).

<!-- tidemark-holdings -->

| **Data** | **Side** | **How a Clone Holds It** |
|---|---|---|
| [The station catalog](stations.md) | Gauge | *Ships with the clone in `src/tidemark/gauges/`, rebuilt by [`mise run data:catalog`](../reproduce/tasks.md#data), and [`mise run data:catalog -- --check`](../reproduce/tasks.md#data) compares it with the NERACOOS ERDDAP[^gmri2026], NOAA CO-OPS[^coops2026], the Hohonu dashboard[^hohonu2026], and the USGS Water Data API[^usgs1994]* |
| [Each gauge's series](series.md) | Gauge | *Fetched into `data/gauges/` from the NERACOOS ERDDAP[^gmri2026], NOAA CO-OPS[^coops2026], and the USGS Water Data API[^usgs1994] by [`mise run data:fetch:gauges`](../reproduce/tasks.md#data)* |
| [The SWOT passes](swot.md) | Satellite | *Fetched into `data/swot/` from PO.DAAC[^swot2025] by [`mise run data:fetch:swot`](../reproduce/tasks.md#data), with a free NASA Earthdata login, which [`mise run data:login:earthdata`](../reproduce/tasks.md#data) saves, and from AVISO[^aviso2024] by [`mise run data:fetch:swot l3`](../reproduce/tasks.md#data), with a free AVISO+ login, which [`mise run data:login:aviso`](../reproduce/tasks.md#data) saves* |
| [The pass schedule](../methods/schedule.md) | Satellite | *Ships with the clone in `src/tidemark/swot/` as tables computed from the SWOT passes a fetch keeps[^swot2025], rebuilt by [`mise run data:schedule`](../reproduce/tasks.md#data), and [`mise run data:schedule -- --check`](../reproduce/tasks.md#data) compares them with a rebuild* |

<!-- /tidemark-holdings -->

## The Shared Key

Three columns join one table to another, each named the same way in every table carrying it, so a gauge's rows in one table meet its rows in the next, and each table on the pages below marks them as a shared key rather than describing them again.

<!-- tidemark-joins -->

| **Column** | **Holds** |
|---|---|
| `station` | *Which gauge a row is about, named as the station catalog files it* |
| `cycle_number` | *Which repeat of SWOT's ground track a row comes from* |
| `pass_number` | *Which pass a row comes from, a number it keeps every cycle* |

<!-- /tidemark-joins -->

## The Data Directory

Each source's files, and the record of each run, sit in their own directory under `data/`, which git ignores, so nothing a fetch writes, the stakeholder shares, or a run records enters the repository. [`mise run data:clean`](../reproduce/tasks.md#data) clears what a fetch left behind there and keeps `data/provided/` and `data/runs/`.

A file the stakeholder shares reaches a clone by hand rather than through a fetch, requested from the authors and placed under `data/provided/`, which `mkdir -p data/provided` creates in a fresh clone. A gauge's series takes the form [The Stakeholder's Series](series.md#the-stakeholder-s-series) sets out.

## The Weekly Release

Each weekly release carries a Zstandard tar of what each fetch keeps, one for the OpenStreetMap coastline, one for the NOAA stations, one for the ERDDAP gauges, one for the USGS gauges, one for the GEOID18 grid, one for NGL's table, and one for each SWOT file, Level 2 and Level 3, each opening on a `CREDITS.md` naming its source and quoting its terms. On release day, [`mise run gha:roll`](../reproduce/tasks.md#github-actions) fetches every source, packs the tars through [`mise run data:pack`](../reproduce/tasks.md#data), puts them on the week's draft release, and publishes it once `main` still heads the commit they were packed from. Before anything goes on the draft, [`mise run data:schedule -- --check`](../reproduce/tasks.md#data) and [`mise run data:excerpt -- --check`](../reproduce/tasks.md#data) rebuild the pass schedule and the example pass from exactly the parts `parts.json` records against the store just packed, so the release carries every part the shipped tables were built from, and the draft takes the site the `🌊 Pages` workflow built from that commit as `site.tar`, which [The Sandbox](../reproduce/sandbox/index.md) replays a release against. A tar past the 2 GiB GitHub allows a release file is written in numbered pieces.

A pack writes a tar again only where what it was packed from has changed or the tar is not whole. Beside each tar it records the fingerprint of each directory the tar holds (*the text of its `manifest.json` and the SHA-256 digest of every other file*), the tar's credits, a digest of the packing code, and the Zstandard version, keeping a whole tar whose record reads the same. Since the same files pack into the same bytes, [`mise run gha:attach`](../reproduce/tasks.md#github-actions) then reads the draft again, keeps each file it carries whole under the packed file's digest, deletes the tar's other files, a piece past a shrinking count among them, and uploads only what the draft lacks, so the roll publishes once the draft carries exactly the pack's files beside the site.

A fetch reads through `gh` the newest release carrying its tar, passing over any release later than the version of the package it runs from, and seeds what `data/` lacks before it downloads anything from osmdata, NOAA, PO.DAAC, AVISO, PROJ, or NGL, or asks the USGS for any reading, as [The First Fetch](series.md#the-first-fetch) and [Seeding From a Release](swot.md#seeding-from-a-release) set out, and a SWOT fetch reads its source's list of passes ahead of that seed, since that list names the passes the seed fills. Under `--release`, a fetch of the SWOT passes or the NOAA stations instead seeds from the one release a tag or a day names, listing and fetching nothing, and the ERDDAP and USGS gauges stay out of that seed. A SWOT tar holds each file's passes and its `manifest.json`, whereas no tar holds the samples table, which every fetch fills again from the passes, and the Level 3 tar holds the parts the fetch cuts from AVISO's product with what the pipeline adds to them rather than its files as AVISO serves them, as [The AVISO License](swot.md#the-aviso-license) sets out. Release 1.2.0 and each one after it carries these modified parts beside `ssha_unedited`, whereas releases 1.0.0 and 1.1.0 carry AVISO's product as the fetch cut it, which [a replay](../reproduce/sandbox/index.md#replaying-a-release) of either tag reads, and [`mise run data:pack -- --release 1.1.0`](../reproduce/tasks.md#data) writes the modified tar of either locally. No tar holds `data/provided/` or `data/runs/`. A `gh` holding no login that reads the private repository, which `gh auth login` saves, leaves the fetch naming why it seeded nothing and asking each source for everything, whereas a fetch under `--release` fails once, naming the release, and seeds nothing.

A source can revise what an earlier release carries, as NOAA does when it verifies a month, the USGS when it approves a provisional reading, and AVISO when it reprocesses a Level 3 pass, and each published release keeps what it shipped with. The fetch ahead of the next release replaces whatever its own checks show changed at a source, and records each replacement in the `revisions.json` beside the directory's `manifest.json`, which the tar carries, naming the range or the pass, the instant of the fetch, and what showed the revision:

| **Source** | **Replaced Once** | **Recorded As** |
|---|---|---|
| NOAA's CO-OPS | *NOAA has verified a month since, or a month's verified monthly mean has changed* | `verified` or `mean` |
| The NERACOOS ERDDAP | *A reading the ERDDAP revised or received late changed the tally of a run of days before the newest reading's day* | `tally` |
| The USGS Water Data API | *USGS modified a reading on a day before the newest reading's day, as it does when it approves a provisional one* | `modified` |
| PO.DAAC's Level 2 product | *The archive lists a pass's file under a newer CRID or product counter* | `crid` or `counter` |
| AVISO's Level 3 product | *The catalog lists a pass under `reproc` whose part reads `forward`* | `reproc` |

A reader comparing two releases therefore tells a revision in the data from a change in method through the replacements fetched after the earlier release was published, and a fetch seeding from a release takes the release's replacements beside its files. A preliminary NOAA month read again on every rerun is replaced with no entry, since only a verification or a changed mean counts, and a change of request, such as another reach, empties a directory's record with its files. A revision these checks miss, such as a NOAA correction to a reading's flags that leaves its month's verified mean as it was, or a correction a source announces, reaches the next release once [`mise run gha:attach -- --refresh`](../reproduce/tasks.md#github-actions) asks every source for every file again ahead of it, or once `mise run gha:roll -- --refresh` does on release day, which carries the revision into the data with no entry, since only what the checks show enters the record.

## Credits

Beside each source's name below stands the acknowledgment its terms ask of work using its data, or the line its publisher gives where the data are in the public domain, which the site sets out here once and the `CREDITS.md` opening a release tar sets beneath the citation of each source whose data the tar holds. [`mise run docs:render`](../reproduce/tasks.md#docs) writes the list from each product's entry in `docs/references.bib`.

<!-- tidemark-credits -->

- **AVISO/DUACS, CNES**[^aviso2024], *"The SWOT L3_LR_SSH product, derived from the L2 SWOT KaRIn low rate ocean data products (NASA/JPL and CNES), is produced and made freely available by AVISO and DUACS teams as part of the DESMOS Science Team project." CNES licenses the product under the AVISO License, <https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf>, and Tidemark modified it, keeping only the lines and the pixels of each pass within reach of a gauge and the variables its tables read, and adding each sample's correction, height, and distances to the gauge and the coast.*
- **GMRI, NERACOOS**[^gmri2026], *These research findings were informed in part by data provided by the Northeastern Regional Association of Coastal Ocean Observing Systems (NERACOOS) and accessed through NERACOOS's ERDDAP. NERACOOS is a component of the U.S. Integrated Ocean Observing System.*
- **Natural Earth**[^naturalearth2022], *Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com. In the public domain.*
- **NOAA ETOPO1**[^ngdc2009], *Amante, C. and B.W. Eakins, 2009. ETOPO1 1 Arc-Minute Global Relief Model: Procedures, Data Sources and Analysis. NOAA Technical Memorandum NESDIS NGDC-24. National Geophysical Data Center, NOAA. doi:10.7289/V5C8276M.*
- **NOAA National Ocean Service**[^noaa2026], *The conversions between vertical datums obtained through the use of original VDatum originate with NOAA/NOS.*
- **OpenStreetMap**[^osm2026], *© OpenStreetMap contributors, available under the Open Database License (ODbL), <https://opendatacommons.org/licenses/odbl/1-0/>. The cut of the coastline each release carries, the distance to the coast each sample of the example pass holds, which the package and the site ship, and the distance to the coast each Level 3 part a release carries holds are derived from it, so Tidemark offers them under the same license, as its share-alike terms set out, and a table a run derives from the coastline takes the same terms wherever it is shared, the samples table for its coastline_distance column and the coasts table whole, every value of which is computed from those distances.*
- **GMRT**[^ryan2009], *Depths and heights from the Global Multi-Resolution Topography Synthesis (GMRT), <https://www.gmrt.org/>, described by Ryan et al. in Geochemistry, Geophysics, Geosystems 10(3), Q03014, and licensed under CC BY 4.0, <https://creativecommons.org/licenses/by/4.0/>. Tidemark modified them, tracing closed steps of depth and height from the grid as lines.*
- **Statistics Canada**[^statcan2021], *Adapted from Statistics Canada, Provinces/Territories, Cartographic Boundary File, 2021 Census, January 1, 2021. This does not constitute an endorsement by Statistics Canada of this product.*
- **USGS**[^usgs1994], *Credit: U.S. Geological Survey*

<!-- /tidemark-credits -->

## The Pages

[Inside the Station Catalog](stations.md) follows the table of every gauge back to the services behind it, and the first steps of [The Analysis Graph](../methods/graph.md#anchors-and-targets) read its anchors and its targets.

[The Gauge Series](series.md) then follows each of those gauges' water levels from the service that publishes them into one table.

[The Satellite Passes](swot.md) follows each SWOT pass near a gauge from PO.DAAC and AVISO into a table of samples for each of the three products it keeps, and [The Pass Schedule](../methods/schedule.md#distance-across-the-swath) measures each gauge's place across the swath from its nadir tracks.

[The Service Records](records.md) closes the section on the record each service answers in, for a reader adding a source.

Each kind of data brings an error of its own into the comparison, and [Studies](../studies/index.md) sets out how other teams have measured and worked around each place one can enter.

[^gmri2026]: Gulf of Maine Research Institute & Brown University 2026. "NERACOOS ERDDAP." *Northeastern Regional Association of Coastal Ocean Observing Systems*. <https://data.neracoos.org/erddap/>.

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

[^hohonu2026]: Hohonu 2026. "Hohonu Dashboard." <https://dashboard.hohonu.io/>.

[^usgs1994]: United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^aviso2024]: AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>.

[^naturalearth2022]: Natural Earth 2022. "Natural Earth 1:10m Physical Vectors: Land, Minor Islands, and Lakes." Version 5.1.1. <https://www.naturalearthdata.com/downloads/10m-physical-vectors/>.

[^ngdc2009]: NOAA National Geophysical Data Center 2009. "ETOPO1 1 Arc-Minute Global Relief Model." *NOAA National Centers for Environmental Information*. <https://doi.org/10.7289/V5C8276M>.

[^noaa2026]: NOAA National Ocean Service 2026. "VDatum." <https://vdatum.noaa.gov/>.

[^osm2026]: OpenStreetMap contributors 2026. "Coastlines." *osmdata.openstreetmap.de*. <https://osmdata.openstreetmap.de/data/coastlines.html>.

[^ryan2009]: Ryan et al. 2009. "Global Multi-Resolution Topography Synthesis." <https://doi.org/10.1029/2008GC002332>.

[^statcan2021]: Statistics Canada 2021. "Provinces/Territories, Cartographic Boundary File, 2021 Census." <https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000b21a_e.zip>.
