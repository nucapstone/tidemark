# Inside the Station Catalog

Comparing a satellite pass against a tide gauge starts with knowing where the gauge sits and what measures the water there, and ***Tidemark*** holds both in a table the package ships, `src/tidemark/gauges/stations.parquet`, carrying every gauge the comparison reads. This page names the service behind each column and how a rebuild writes the table, whereas [Gauges and Gaps](coverage.md) sets out which gauges it keeps, how each one is classified, and what it still leaves empty.

## The Services

The gauges this project serves are the network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, built from gauges by two makers, Hohonu and Greenstream. NERACOOS publishes one dataset per gauge on its [ERDDAP server](https://data.neracoos.org/erddap/), and that server carries gauges from other operators beside them, the USGS on the Kennebec and the Saco and Brown University at Rockland among them.

Each dataset id opens on the name of the gauge's maker or of the network running it, and the catalog writes a gauge into the table only where it declares that vendor. The vendor sets whether the gauge arrives as an [anchor or a target](coverage.md#anchors-and-targets), which no service publishes. The table below is written from `Vendor.known` in `src/tidemark/gauges/vendors.py` and from the station catalog by `mise run docs:render`.

<!-- tidemark-vendors -->

| **Prefix** | **Vendor** | **Its Gauges** | **Gauges in the Table** |
|---|---|---|---|
| `brown` | [Brown University](https://www.brown.edu/) | Targets | 2 |
| `greenstream` | Greenstream | Targets | 5 |
| `hohonu` | [Hohonu](https://www.hohonu.io/) | Targets | 15 |
| `usgs` | [USGS](https://www.usgs.gov/) | Anchors | 4 |

<!-- /tidemark-vendors -->

The stations NOAA operates come from its Center for Operational Oceanographic Products and Services (CO-OPS), whose [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) lists every water level station it operates and, for a station it has removed, the first and last dates of its series. The same answer carries each station's datum table in meters, from which the catalog keeps the heights of NAVD 88 and of mean lower low water above the station datum, the epoch those datums average over, and the date CO-OPS accepted them, so `mise run data:catalog -- --check` reports a revision of any of them. A station takes NAVD 88 wherever that table lists `NAVD88` and mean lower low water otherwise, the datum its series is read on. Its series comes from the CO-OPS Data API on the station datum, and the series reads each height on the station's datum as that height less the datum's height above the station datum, beside `stnd_meters`, `sigma_meters`, the four `coops_` flags, and `verified`, as [A NOAA Station's Reading](series.md#a-noaa-station-s-reading) sets out.

Neither service publishes whether a gauge measures the water by ultrasound or by radar, so the catalog reads that from the [Hohonu dashboard](https://dashboard.hohonu.io/), which renders a page per station naming the sensors installed there.

Every request a thread sends goes through that thread's one session, which names this project in its `User-Agent` and retries a request the service never answered, answered with a server error, or refused as too many requests from one address, waiting as long as its `Retry-After` header asks, or else longer each time, whereas a refusal the service meant is never retried, apart from the 403 the CO-OPS throttle answers with, which [The Gauge Series](series.md#a-noaa-station-s-months) sets out.

## The Columns

<!-- tidemark-stations -->

| **Column** | **Holds** | **Filled From** |
|---|---|---|
| `station` | *The key every step reads a gauge by* | The ERDDAP and CO-OPS |
| `anchor` | *Whether an agency has already established this gauge's vertical reference* | The vendor and CO-OPS |
| `coops_id` | *The NOAA station id, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `datum` | *The vertical datum this gauge's water levels are read on, meaning the surface that counts as zero height* | The ERDDAP and CO-OPS |
| `datum_accepted` | *The date CO-OPS accepted the NOAA station's datum heights, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `datum_epoch` | *The years the NOAA station's tidal datums average over, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `hohonu` | *The Hohonu dashboard station the sensor type is read from, which stays empty where a gauge has none* | The previous table |
| `latitude` | *Where the gauge sits in degrees north, inside Maine's extent* | The ERDDAP and CO-OPS |
| `longitude` | *Where the gauge sits in degrees east, inside Maine's extent* | The ERDDAP and CO-OPS |
| `mllw_stnd_m` | *The height of mean lower low water in meters above the NOAA station's station datum* | CO-OPS |
| `name` | *The place the gauge sits* | The ERDDAP and CO-OPS |
| `navd88_stnd_m` | *The height of NAVD 88 in meters above the NOAA station's station datum, which stays empty where the station has no NAVD 88 tie* | CO-OPS |
| `operator` | *Who runs the gauge* | The ERDDAP and CO-OPS |
| `retired` | *The date NOAA removed the station, which stays empty while it operates* | CO-OPS |
| `sensor` | *How the gauge measures the distance to the water, by ultrasound or by radar, which stays empty where the Hohonu dashboard names no sensor* | The Hohonu dashboard |
| `sensor_navd88_m` | *The surveyed elevation of the sensor in meters above NAVD 88, empty where the table carries no survey* | The previous table |
| `source` | *Which service supplied the row, either the NERACOOS ERDDAP or NOAA CO-OPS* | The ERDDAP and CO-OPS |
| `survey_date` | *The date the survey ran, empty where the table carries no survey* | The previous table |
| `survey_frame` | *The reference frame the survey worked in, empty where the table carries no survey* | The previous table |
| `survey_geoid` | *The geoid model the survey read its height above sea level from, empty where the table carries no survey* | The previous table |
| `survey_method` | *How the survey established the elevation, empty where the table carries no survey* | The previous table |
| `survey_uncertainty_m` | *The vertical uncertainty the survey reports in meters, empty where the table carries no survey* | The previous table |
| `usgs_id` | *The USGS monitoring location a USGS gauge's series is read from, which stays empty on every other gauge* | The USGS Water Data API |
| `vendor` | *The gauge's maker or the network running it, read from the dataset id's prefix* | The ERDDAP |

<!-- /tidemark-stations -->

Several columns carry a value, whichever service a row came from, since every gauge needs a key, a place name, a position, and an operator. The columns no service publishes read out of the table a rebuild is about to replace, which is how a gauge's Hohonu station and the stakeholder's survey values survive one. `vendor` comes from the ERDDAP alone, so it stays empty on a row that reached the table from CO-OPS, whereas `datum` comes from both services in the one spelling `Datum` declares for every source, `navd` for NAVD 88 and `mllw` for mean lower low water.

## Rebuilding the Table

The package ships the catalog rather than fetching it, since every step looks a gauge up by the one key the table indexes it under. Rebuild it from the services:

```bash
mise run data:catalog
```

Read the same services without writing anything:

```bash
mise run data:catalog -- --check
```

The check prints every station the live answer adds, drops, or changes, and exits 1 when anything differs. A rebuild sends its requests one at a time through its thread's one session, reading the ERDDAP's search, its dataset listing, and the CO-OPS station listing once each, then one page per gauge it writes from the ERDDAP for the datum, one per mapped gauge for the sensor, and one per NOAA station, whose answer carries its datum table. [The Command Line](../reference/commands.md#tidemark-catalog) describes the `tidemark catalog` subcommand behind both commands.

Both modes print a notice for anything the services left unread or a gauge the table leaves out, and a notice is information rather than a failure, so a rebuild writes the table from every gauge it can read, whatever it found:

- A gauge maps to no Hohonu station, so its sensor type stays unread.
- A gauge's dashboard station lists no sensor at all.
- A gauge the catalog writes from the ERDDAP names a datum other than NAVD 88 for its own water level, or names none at all.
- The ERDDAP and the Hohonu dashboard place a gauge more than a thousandth of a degree apart, which is about **111 meters** north to south and about 80 meters east to west at these latitudes.
- A column no service publishes has gone missing from the table, so every gauge would read it as empty.
- A gauge's dataset id opens on a prefix the catalog declares no vendor under, so the table leaves it out, and the check lists it among the stations the live answer adds until `Vendor.known` declares its vendor.
