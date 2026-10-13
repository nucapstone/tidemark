# The Gauge Series

Each gauge the NERACOOS ERDDAP publishes records the water beneath it, one reading after another, and those readings are what the comparison sets beside each satellite pass. This page sets out what a reading holds, how the series are fetched, and how each one becomes the same table, whatever gauge it came from, whereas [Gauges and Gaps](coverage.md) names which gauges those are.

## A Reading and Its Flags

Every reading pairs the instant it was taken, in UTC, with the water surface elevation the network publishes for it, in meters above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*), which the ERDDAP names `navd88_meters` on every gauge the catalog fetches. The USGS gauges read every six minutes, the Greenstream gauges every six or fifteen, and the Brown University gauges about once a minute, whereas a Hohonu gauge reads anywhere from every half minute to every twelve minutes, and one gauge's step can change partway through its series, so each reading carries its own instant rather than sitting on a fixed step.

Beside each elevation sit the flags the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality tests set, one column for each of the gross range, rate of change, spike, and flat line tests, and an aggregate flag summarizing the tests' flags. A flag is a code, which the ERDDAP's own attributes pair with a name:

| **Code** | **Meaning** |
|---|---|
| 1 | *Good* |
| 2 | *Unknown* |
| 3 | *Suspect* |
| 4 | *Failing* |
| 9 | *Missing* |

The gauge at Scarborough and the USGS gauges publish no flags at all, and the Brown University gauge on Lindsey Brook publishes every flag but the flat line test's, so each column a gauge leaves out stays empty in its series.

## Fetching the Series

`mise run data:fetch:gauges` fetches every gauge's whole series from the NERACOOS ERDDAP, from its first reading to now, as the [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) the ERDDAP answers with through [erddapy](https://ioos.github.io/erddapy/). Naming gauges after `--` fetches those alone, and `-- --refresh` fetches each whole series again.

### What a Gauge Keeps

Each gauge keeps a directory under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/`*), holding one Parquet file for each range of its series, named for the instants the range starts and ends, beside a `manifest.json` naming the columns every range carries.

| **Fetch** | **Asks the ERDDAP For** |
|---|---|
| The first, and each under `--refresh` | *The whole series, from 1970-01-01, the instant ERDDAP counts time from* |
| Every other | *A tally of each month, then of each day of every month whose tally differs from the gauge's, and the readings of the days that differ* |

The short ranges reruns leave are joined on disk into one range once they span 30 days together or number 30. A gauge therefore holds one file for its series up to its first fetch, about one for each month after, and at most 30 for the month since, however often it is fetched.

### Catching Up

A rerun asks the ERDDAP how many readings each month holds and what each column averages there, through the `orderByCount` and `orderByMean` filters its [tabledap service](https://data.neracoos.org/erddap/tabledap/documentation.html) offers, and compares both with the same tally of the readings the gauge holds. For each month that differs, it asks the same of each day, and then asks only for the readings of the days that differ.

- A reading that reaches the ERDDAP after a rerun has already asked past its time, and one the ERDDAP revises, each change the tally of their day, so the next rerun finds them, wherever they fall.
- The newest reading's spike flag reads 2 until the next reading arrives, since the [QARTOD spike test](https://ioos.github.io/ioos_qc/api/ioos_qc.html#ioos_qc.qartod.spike_test) judges a reading against the ones on either side of it, so its day's tally changes, and the next rerun reads that day again.
- The run of days reaching past the newest reading held is asked for up to now and saved as a range of its own, whereas an earlier day that differs is written into the file already holding it, so each instant is still read from the file fetched last.
- A gauge whose tallies all agree asks for no reading at all, and the fetch says it found nothing new.

The ERDDAP answers a tally as CSV, since its Parquet response to an `orderBy` filter holds no bytes, and each tally of a whole series runs to a few kilobytes.

### Columns and Failures

- A whole fetch and each join read the columns from the information table the ERDDAP keeps for the dataset, and every other fetch reads them from `manifest.json`, turning to that table where the server refuses a tally or a query naming them.
- A gauge that publishes other columns than its `manifest.json` names, such as one that starts publishing a flag, is fetched whole again, so every range carries the same columns.
- A fetch or a join that stops partway, or an answer that is not Parquet, leaves no file under a range's name, so the next fetch asks again.
- A gauge whose dataset holds no reading keeps its series as an empty table.
- An answer holding no reading leaves the readings a gauge holds in place, whether it answers the days reaching past the newest reading or an earlier day whose tally differs, and the fetch names the gauge and the instant it asked from.

### Revised Readings

The USGS publishes its gauges' readings as [provisional](https://waterdata.usgs.gov/provisional-data-statement/), and a [Water Mission Area policy memorandum](https://water.usgs.gov/water-resources/memos/memo.php?id=452) requires their approval within 150 days, within 240 days, or by June 1 of the following year, by the category of the site, so a USGS reading can change long after it was first fetched. A revision changes the average its day's tally carries, so the next rerun fetches that day again and writes it into the file holding it, with no `--refresh` needed.

### Two Gauges at a Time

A fetch runs two gauges at a time, the number of requests the ERDDAP [processes at once from one address](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequestsactive) by default.

- A `429` the server answers past its [limit on the requests it accepts](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequests) carries no `Retry-After` header, so the fetch sends the request again up to three times, after no wait, then one second, then two.
- A gauge the server still refuses, or answers with a file that is not Parquet, is named on a line of its own while every other gauge is fetched, and the task then exits 1.

## One Table Whatever the Gauge

`load_series` reads one gauge's series over a span from every range it holds into a table whose columns run the station key, the instant, the elevation, then every flag column, the same columns in the same order for every gauge.

- Each instant reads from the range fetched last among those covering it, so a reading the server revised or removed between two fetches reads as the later fetch answered.
- A flag column a gauge never published stays empty rather than absent.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty.
- Every reading and every flag of one range stay, including two readings at one instant that differ.

## A Series the Stakeholder Provides

The stakeholder may provide a gauge's series as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC and `navd88_meters` under the names the ERDDAP uses, with any flag column beside them under its ERDDAP name and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ERDDAP's, and the ERDDAP's readings outside every stretch stay. The stretches are read from the whole file, so one reaching past either end of a span replaces the ERDDAP's readings up to that end. A fetch of the gauge still has to run, since the loader reads the provided file beside what the ERDDAP answered.
