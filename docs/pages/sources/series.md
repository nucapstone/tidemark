# The Gauge Records

Each gauge the NERACOOS ERDDAP publishes keeps a record of the water beneath it, one reading after another, and those readings are what the comparison sets beside each satellite pass. This page sets out what a reading holds, how the records are fetched, and how each one becomes the same table whatever gauge it came from, whereas [Gauges and Gaps](coverage.md) names which gauges those are.

## A Reading and Its Flags

Every reading pairs the instant it was taken, in UTC, with the water surface elevation the network publishes for it, in meters above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*), which the ERDDAP names `navd88_meters` on every gauge the catalog fetches. The USGS gauges read every six minutes and the Greenstream gauges every six or fifteen, whereas a Hohonu gauge reads anywhere from every half minute to every twelve minutes, and one gauge's step can change partway through its record, so each reading carries its own instant rather than sitting on a fixed step.

Beside each elevation sit the flags the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality tests set, one column for each of the gross range, rate of change, spike, and flat line tests and an aggregate flag summarizing the four. A flag is a code, which the ERDDAP's own attributes pair with a name:

| **Code** | **Meaning** |
|---|---|
| 1 | *Good* |
| 2 | *Unknown* |
| 3 | *Suspect* |
| 4 | *Failing* |
| 9 | *Missing* |

The gauge at Scarborough and the USGS gauges publish no flags at all.

## Fetching the Records

`mise run data:gauges` fetches every gauge's whole record from the NERACOOS ERDDAP, from its first reading to now, asking for its [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) through [erddapy](https://ioos.github.io/erddapy/). Naming gauges after `--` fetches those alone, `-- --start 2025-01-01` starts the record of a gauge holding no range yet on that day in place of its first reading, and `-- --refresh` fetches each gauge's whole record again.

Each gauge keeps one directory under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/`*), holding one file for each range of its record the ERDDAP answered with, named for the instant the range starts and the instant it ends, beside a `manifest.json` recording the columns every range carries. A gauge's first fetch saves its whole record as one range, starting at 1970-01-01, the instant ERDDAP counts time from, and each rerun asks for two ranges at most:

- The newest range again, from its first instant to now, replacing its file while the newest reading the gauge holds falls less than 30 days after that instant, and otherwise a new newest range from three hours before that reading to now, since a reading can reach the ERDDAP more than an hour after it is taken
- An earlier range, only where `--start` reaches before the first instant the gauge's ranges cover

A newest range is kept as it stands once the newest reading falls 30 days after its first instant, so a gauge keeps one file for its record up to its first fetch and about one for each month after.

- A gauge publishing other columns than its `manifest.json` records, such as one that starts publishing a flag, is fetched whole again, so every range carries the same columns.
- A fetch that stops partway leaves no file under a range's name, so the next fetch asks for that range again.
- A range the ERDDAP holds no reading for, such as the months before a gauge joined the network that `--start` reaches back to, is kept as an empty table, since the server answers such a query with an error naming it rather than with a file.

The USGS gauges publish their readings as [provisional](https://waterdata.usgs.gov/provisional-data-statement/), subject to revision until the agency approves them. A rerun reads again only the newest range, so a revised reading older than that range reaches `data/gauges/` when `-- --refresh` fetches the gauge's whole record again.

A fetch runs two gauges at a time, the number of requests the ERDDAP [processes at once from one address](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequestsactive) by default. Where the server refuses a request past its [limit on the requests it accepts](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequests), its `429` carries no `Retry-After` header, so the fetch sends the request again up to three times, waiting no time, then one second, then two.

## One Table Whatever the Gauge

`load_series` reads every range of one gauge's record that overlaps a span into a table whose columns run the station key, the instant, the elevation, then every flag column, the same columns in the same order for every gauge.

- Where two ranges hold readings at one instant, the readings of the range fetched later are kept, so a reading the server revised between the two fetches appears once.
- A flag column a gauge never published stays empty rather than absent.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty, so an average over the series skips it.
- Every reading and every flag of one range stay, including two readings at one instant that differ.

## A Record the Stakeholder Provides

The stakeholder may provide a gauge's record as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC and `navd88_meters` under the names the ERDDAP uses, with any flag column beside them under its ERDDAP name and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ERDDAP's, and the ERDDAP's readings outside every stretch stay. A fetch of the gauge still has to run, since the loader reads the provided file beside what the ERDDAP answered.
