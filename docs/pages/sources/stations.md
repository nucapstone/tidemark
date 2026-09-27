# Inside the Station Catalog

Comparing a satellite pass against a tide gauge starts with knowing where the gauge sits and what measures the water there, and ***Tidemark*** holds both in one table the package ships, `src/tidemark/gauges/stations.parquet`, carrying every gauge the comparison reads. This page names the service behind each column, the rules that keep a gauge in the table, and the columns that stay empty.

## The Services

The gauges this project serves are the network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, built from gauges by two makers, Hohonu and Greenstream. NERACOOS publishes one dataset per gauge on its [ERDDAP server](https://data.neracoos.org/erddap/), and that server carries gauges from other operators beside them, including four the USGS runs on the Kennebec and the Saco.

The reference stations NOAA operates come from its Center for Operational Oceanographic Products and Services (CO-OPS), whose [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) lists every water level station it operates and, for a station it has removed, the first and last dates of the record.

Neither service publishes whether a gauge measures the water by ultrasound or by radar, so the catalog reads that from the [Hohonu dashboard](https://dashboard.hohonu.io/), which renders a page per station naming the sensors installed there.

Every request a thread sends goes through that thread's one session, which names this project in its `User-Agent` and retries a request the service never answered, one it answered with a server error, and one it refused as too many requests from one address, waiting as long as the service's `Retry-After` header asks or else longer between attempts each time. Any other refusal is never retried, since no number of attempts changes it.

## The Columns

<!-- tidemark-stations -->

| **Column** | **Holds** | **Filled From** |
|---|---|---|
| `station` | *The key every stage reads a gauge by* | The ERDDAP and CO-OPS |
| `anchor` | *Whether an agency has already established this gauge's vertical reference* | The operator |
| `coops_id` | *The NOAA station id, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `datum` | *The vertical datum this gauge's water levels are measured from, meaning the surface that counts as zero height* | The ERDDAP |
| `hohonu` | *The Hohonu dashboard station the sensor type is read from, which stays empty where a gauge has none* | The previous table |
| `latitude` | *Where the gauge sits in degrees north, inside Maine's extent* | The ERDDAP and CO-OPS |
| `longitude` | *Where the gauge sits in degrees east, inside Maine's extent* | The ERDDAP and CO-OPS |
| `name` | *The place the gauge sits* | The ERDDAP and CO-OPS |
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
| `vendor` | *The maker of a low-cost gauge or the operator of a gauge from another network, read from the dataset id's prefix* | The ERDDAP |

<!-- /tidemark-stations -->

Several columns carry a value whichever service a row came from, since every gauge needs a key, a place name, a position, and an operator. The columns no service publishes read out of the table a rebuild is about to replace, which is how a gauge's Hohonu station and the stakeholder's survey records survive one. `datum` and `vendor` come from the ERDDAP alone, so both stay empty on a row that reached the table from CO-OPS.

The table pairs no gauge with a reference station, since which reference station a gauge is compared against depends on which satellite passes reach both of them.

## Rebuilding the Table

The catalog is the one input the package ships rather than fetches, since every stage looks a gauge up by the one key the table indexes it under. Rebuild it from the services:

```bash
mise run data:catalog
```

Read the same services without writing anything, which is what to run before a release:

```bash
mise run data:catalog -- --check
```

The check prints every station the live answer adds, drops, or changes, and exits 1 when anything differs, so it fails a release that would otherwise ship a stale table. A rebuild reads the ERDDAP's search and its dataset listing once each and the CO-OPS station listing once, then one page per gauge for the datum, one per mapped gauge for the sensor, and one per reference station, which comes to around fifty requests over the shared session. [The Command Line](../reference/commands.md#tidemark-catalog) describes the `tidemark catalog` subcommand behind both of those runs, beside every other subcommand the package carries.

Both modes print a notice for anything the services left unread, and a notice is information rather than a failure, so a rebuild writes the table whatever it found:

- A gauge maps to no Hohonu station, so its sensor type stays unread.
- A gauge's dashboard station lists no sensor at all.
- A gauge names a datum other than NAVD 88 for its own water level, or names none at all.
- The ERDDAP and the Hohonu dashboard place a gauge more than a thousandth of a degree apart, which is about **111 meters** north to south and about 80 meters east to west at these latitudes.
- A column no service publishes has gone missing from the table, so every gauge would read it as empty.

Which gauges the catalog keeps, how each one is classified, and what it still leaves empty are set out in [Gauges and Gaps](coverage.md).
