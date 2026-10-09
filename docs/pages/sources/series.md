# The Gauge Series

Each gauge records the water beneath it, one reading after another, and those readings are what the comparison sets beside each satellite pass. This page sets out what a reading holds, how the series are fetched from the NERACOOS ERDDAP and, for the NOAA stations, from NOAA's CO-OPS Data API, and how each one becomes the same table, whatever gauge it came from, whereas [Gauges and Gaps](coverage.md) names which gauges those are.

## A Reading and Its Flags

Every reading pairs the instant it was taken, in UTC, with the water surface elevation published for it, in meters above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*) at every gauge but Bar Harbor, an elevation the ERDDAP names `navd88_meters` on every gauge fetched from it. The NOAA stations and the USGS gauges read every six minutes and the Greenstream gauges every six or fifteen, whereas a Hohonu gauge reads anywhere from every half minute to every twelve minutes, and one gauge's step can change partway through its series, so each reading carries its own instant rather than sitting on a fixed step.

Beside each elevation sit the flags the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality tests set, one column for each of the gross range, rate of change, spike, and flat line tests, and an aggregate flag summarizing the four. A flag is a code, which the ERDDAP's own attributes pair with a name:

| **Code** | **Meaning** |
|---|---|
| 1 | *Good* |
| 2 | *Unknown* |
| 3 | *Suspect* |
| 4 | *Failing* |
| 9 | *Missing* |

The gauge at Scarborough and the USGS gauges publish no flags at all, and the NOAA stations publish flags of their own in place of QARTOD's.

### A NOAA Station's Reading

A NOAA station's reading carries the columns below beside its instant, read against the Data API's [response help page](https://api.tidesandcurrents.noaa.gov/api/prod/responseHelp.html), and each stays empty on every other gauge. Its elevation sits above NAVD 88 wherever the station's datum table carries the tie, which is at every NOAA station the catalog carries but Bar Harbor, as [The NOAA Stations](coverage.md#the-noaa-stations) sets out.

| **Column** | **Holds** |
|---|---|
| `mllw_meters` | *The water surface elevation in meters above mean lower low water, at Bar Harbor alone, so its heights never enter `navd88_meters`* |
| `sigma_meters` | *The standard deviation of the one-second samples behind the reading* |
| `coops_outliers_or_inferred` | *The first flag, which on a preliminary reading counts the one-second samples outside three standard deviations of their mean and on a verified one reads 1 where NOAA inferred the value, as the CSV's header `O or I (for verified)` names it* |
| `coops_flat_tolerance` | *1 where the reading exceeded the flat tolerance limit* |
| `coops_rate_of_change` | *1 where the reading exceeded the rate of change tolerance limit* |
| `coops_height_limit` | *1 where the reading exceeded the highest or lowest water level expected at the station* |
| `verified` | *Whether NOAA has verified the reading, read from its quality level, `v` where it has and `p` while the reading is preliminary* |

## Fetching the Series

`mise run data:fetch:gauges` fetches every gauge's whole series, from its first reading to now. Each NOAA station's comes from the CO-OPS Data API, as [A NOAA Station's Months](#a-noaa-station-s-months) sets out, and every other gauge's from the NERACOOS ERDDAP, as the [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) the ERDDAP answers with through [erddapy](https://ioos.github.io/erddapy/). Naming gauges after `--` fetches those alone, and `-- --refresh` fetches each whole series again.

### What a Gauge Keeps

Each gauge fetched from the ERDDAP keeps a directory under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/`*), holding one Parquet file for each range of its series, named for the instants the range starts and ends, beside a `manifest.json` naming the columns every range carries.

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

### A NOAA Station's Months

Each NOAA station's series comes from the [CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) as its six-minute `water_level` product, in meters and GMT, on the datum the [station catalog](stations.md) names for the station, a calendar month at a time, since the API serves at most a month of six-minute data a request. The station keeps a directory under `data/gauges/` named for its catalog key (*`data/gauges/NWLON_8418150/`*), holding one file for each month, named for the instants the month spans, beside a `manifest.json` naming the station and the datum.

| **Fetch** | **Asks the Data API For** |
|---|---|
| The first, each under `--refresh`, and any whose `manifest.json` names another datum | *Every month a stretch of six-minute water levels reaches into, as the CO-OPS [data inventory](https://opendap.co-ops.nos.noaa.gov/axis/) lists the stretches, gaps left out* |
| Every other | *Each month the inventory lists a reading in past the newest one held, and, at a station NOAA still operates, each month holding a reading NOAA has not yet verified* |

- The inventory, rather than the date the metadata API gives for a station's establishment, sets where a series starts, since Portland, established in 1910, holds its first six-minute reading in 1996.
- CO-OPS verifies each month in the month after it, as the Data API's [documentation](https://api.tidesandcurrents.noaa.gov/api/prod/) states (*"January data verified in February"*), replacing its preliminary readings, so a rerun reads a preliminary month again until it reads as verified.
- A month held as verified is never asked for again, so a change CO-OPS makes to a verified month reaches the station only under `--refresh`.
- Wells, which NOAA removed in 2022, keeps its readings from 2021 on preliminary, and its inventory lists nothing past its last reading, so a rerun asks for nothing there.
- A station that has nothing new asks the Data API for nothing, and the fetch says it found nothing new.
- A month the Data API holds no reading for is kept as an empty file only while the station holds no reading at all, since an empty answer would otherwise read as the removal of what the station holds.

CO-OPS limits how many requests it accepts from one customer over time, and the Data API's [documentation](https://api.tidesandcurrents.noaa.gov/api/prod/#APIThrottling) recommends sleeping between them without naming a rate, so every request to the Data API and to the inventory waits on one limiter admitting one a second across every station, through [PyrateLimiter](https://pyratelimiter.readthedocs.io/). Every station is fetched at once under that pace, oldest month first, and a terminal shows a bar for each station counting its months. A month the Data API refuses, and an inventory answer that is not XML or lists no stretch at all, each fail their station with a line of its own, and the next fetch asks again from the newest reading held.

### Two Gauges at a Time

A fetch runs two of the gauges fetched from the ERDDAP at a time, the number of requests the ERDDAP [processes at once from one address](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequestsactive) by default, beside the NOAA stations under their own pace.

- A `429` the server answers past its [limit on the requests it accepts](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequests) carries no `Retry-After` header, so the fetch sends the request again up to three times, after no wait, then one second, then two.
- A gauge the server still refuses, or answers with a file that is not Parquet, is named on a line of its own while every other gauge is fetched, and the task then exits 1.

## One Table Whatever the Gauge

`load_series` reads one gauge's series over a span from every range it holds into a table whose columns run the station key, the instant, the elevation above NAVD 88, the one above mean lower low water, then every flag and every other column, the same columns in the same order for every gauge.

- Each instant reads from the range fetched last among those covering it, so a reading the server revised or removed between two fetches reads as the later fetch answered.
- A column a gauge's source never publishes stays empty rather than absent, so the QARTOD columns stay empty at a NOAA station, and the NOAA columns at every gauge fetched from the ERDDAP.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty.
- Every reading and every flag of one range stay, including two readings at one instant that differ.

## A Series the Stakeholder Provides

The stakeholder may provide a gauge's series as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC and `navd88_meters` under the names the ERDDAP uses, with any flag column beside them under its ERDDAP name and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ERDDAP's, and the ERDDAP's readings outside every stretch stay. The stretches are read from the whole file, so one reaching past either end of a span replaces the ERDDAP's readings up to that end. A fetch of the gauge still has to run, since the loader reads the provided file beside what the ERDDAP answered.
