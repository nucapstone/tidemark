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

`mise run data:gauges` fetches every gauge's whole record from the NERACOOS ERDDAP, from its first reading to now, asking for its [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) through [erddapy](https://ioos.github.io/erddapy/). Naming gauges after `--` fetches those alone, and `-- --refresh` fetches each gauge's whole record again, replacing every range it holds.

Each gauge keeps one directory under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/`*), holding one file for each range of its record, named for the instant the range starts and the instant it ends, beside a `manifest.json` recording the columns every range carries. A gauge's first fetch saves its whole record as one range, starting at 1970-01-01, the instant ERDDAP counts time from, and each rerun saves the readings from the newest one the gauge holds up to now as a range of its own. The newest reading is asked for again because the [QARTOD spike test](https://ioos.github.io/ioos_qc/api/ioos_qc.html#ioos_qc.qartod.spike_test) judges a reading against the readings on either side of it, so the newest one's spike flag reads 2 until the reading after it reaches the ERDDAP.

Once the ranges shorter than 30 days saved after the newest range of 30 days or more span 30 days together or number 30, a rerun joins them on disk into one range holding their readings before it asks for the newest. A gauge therefore keeps one file for its record up to its first fetch, about one for each month after, and no more than 30 for the month since, however often it is fetched, and a rerun downloads no reading the gauge holds but its newest.

- A fetch of the whole record and each join read the columns the dataset publishes from the information table the ERDDAP keeps for it, and every other fetch reads them from `manifest.json`, turning to the information table where the server refuses them.
- A gauge publishing other columns than its `manifest.json` records, such as one that starts publishing a flag, is fetched whole again, so every range carries the same columns.
- A fetch or a join that stops partway, or an answer that is not a Parquet file, leaves no file under a range's name, so the next fetch asks for those readings or joins those ranges again.
- A gauge whose dataset holds no reading keeps its record as an empty table, since the server answers such a query with an error naming it rather than with a file.
- An answer holding no reading leaves every range of a gauge that holds readings in place, and the fetch names the gauge and the instant it asked from.

The USGS gauges publish their readings as [provisional](https://waterdata.usgs.gov/provisional-data-statement/), subject to revision until the agency approves them, which a [Water Mission Area policy memorandum](https://water.usgs.gov/water-resources/memos/memo.php?id=452) requires within 150 days, within 240 days, or by June 1 of the following year, according to the category of the site. A rerun asks only for the readings from the newest one a gauge holds, so a revision reaches `data/gauges/` once `--refresh` fetches the gauge's whole record again, which this does for the USGS gauges alone:

```bash
mise run data:gauges -- --refresh USGS_tide_Augusta_ME USGS_tide_Gardiner_ME USGS_tide_Hallowell_ME USGS_tide_Saco_ME
```

A fetch runs two gauges at a time, the number of requests the ERDDAP [processes at once from one address](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequestsactive) by default. Where the server refuses a request past its [limit on the requests it accepts](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequests), its `429` carries no `Retry-After` header, so the fetch sends the request again up to three times, waiting no time, then one second, then two. A gauge the server still refuses, or answers with a file that is not Parquet, is named on a line of its own while every other gauge is fetched, and the task then exits 1.

## One Table Whatever the Gauge

`load_series` reads a gauge's readings over a span from every range of its record into a table whose columns run the station key, the instant, the elevation, then every flag column, the same columns in the same order for every gauge.

- Each instant reads from the range fetched last among those covering it, so a reading the server revised or removed between two fetches reads as the later fetch answered.
- A flag column a gauge never published stays empty rather than absent.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty, so an average over the series skips it.
- Every reading and every flag of one range stay, including two readings at one instant that differ.

## A Record the Stakeholder Provides

The stakeholder may provide a gauge's record as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC and `navd88_meters` under the names the ERDDAP uses, with any flag column beside them under its ERDDAP name and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ERDDAP's, and the ERDDAP's readings outside every stretch stay. The stretches are read from the whole file, so one reaching past either end of a span replaces the ERDDAP's readings up to that end. A fetch of the gauge still has to run, since the loader reads the provided file beside what the ERDDAP answered.
