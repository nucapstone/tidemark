# The Gauge Series

Each gauge records the water beneath it, one reading after another, and those readings are what the comparison sets beside each satellite pass. This page sets out what a reading holds, how the series are fetched from the NERACOOS ERDDAP and, for the NOAA stations, from NOAA's CO-OPS Data API, and how each one becomes the same table, whatever gauge it came from, whereas [Gauges and Gaps](coverage.md) names which gauges those are.

## A Reading and Its Flags

Every reading pairs the instant it was taken, in UTC, with its water surface elevation in meters above the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml) (*NAVD 88*) at every gauge but Bar Harbor, an elevation the ERDDAP names `navd88_meters` on every gauge fetched from it. The NOAA stations and the USGS gauges read every six minutes and the Greenstream gauges every six or fifteen, whereas a Hohonu gauge reads anywhere from every half minute to every twelve minutes, and one gauge's step can change partway through its series, so each reading carries its own instant rather than sitting on a fixed step.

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

A NOAA station's reading carries the columns below beside its instant, read against the Data API's [response help page](https://api.tidesandcurrents.noaa.gov/api/prod/responseHelp.html), and each stays empty on every other gauge. NOAA serves each elevation above the station datum, and the series converts it to NAVD 88 wherever the station's datum table carries the tie, which is at every NOAA station the catalog carries but Bar Harbor, as [The NOAA Stations](coverage.md#the-noaa-stations) sets out. Each converted height is the elevation above the station datum less the height of NAVD 88, or at Bar Harbor of mean lower low water, above the station datum, which [the station catalog](stations.md) keeps.

| **Column** | **Holds** |
|---|---|
| `stnd_meters` | *The water surface elevation in meters above the station datum, as the Data API serves it* |
| `mllw_meters` | *The water surface elevation in meters above mean lower low water, at Bar Harbor alone, so its heights never enter `navd88_meters`* |
| `sigma_meters` | *The standard deviation of the one-second samples behind the reading* |
| `coops_outliers_or_inferred` | *The first flag, which on a preliminary reading counts the one-second samples outside three standard deviations of their mean and on a verified one reads 1 where NOAA inferred the value, as the CSV's header `O or I (for verified)` names it* |
| `coops_flat_tolerance` | *1 where the reading exceeded the flat tolerance limit* |
| `coops_rate_of_change` | *1 where the reading exceeded the rate of change tolerance limit* |
| `coops_height_limit` | *1 where the reading exceeded the highest or lowest water level expected at the station* |
| `verified` | *Whether NOAA has verified the reading, read from its quality level, `v` where it has and `p` while the reading is preliminary* |

## Fetching the Series

`mise run data:fetch:gauges` fetches every gauge's whole series, from its first reading to now. Each NOAA station's comes from the CO-OPS Data API, seeded first from the project's snapshot where the station holds no month, as [A NOAA Station's Months](#a-noaa-station-s-months) and [The Snapshot](#the-snapshot) set out, and every other gauge's from the NERACOOS ERDDAP, as the [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) the ERDDAP answers with through [erddapy](https://ioos.github.io/erddapy/). Naming gauges after `--` fetches those alone, and `-- --refresh` fetches each whole series again, seeding nothing.

### What a Gauge Keeps

Each gauge fetched from the ERDDAP keeps a directory under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/`*), holding one Parquet file for each range of its series, named for the instants the range starts and ends, beside a `manifest.json` naming the columns every range carries.

| **Fetch** | **Asks the ERDDAP For** |
|---|---|
| The first, and each under `--refresh` | *The whole series, from 1970-01-01, the instant ERDDAP counts time from* |
| Every other | *A tally of each month, then of each day from the first month whose tally differs from the gauge's, and the readings of the days that differ* |

The short ranges reruns leave are joined on disk into one range once they span 30 days together or number 30. A gauge therefore holds one file for its series up to its first fetch, about one for each month after, and at most 30 for the month since, however often it is fetched.

### Catching Up

A rerun asks the ERDDAP how many readings each month holds and what each column averages there, through the `orderByCount` and `orderByMean` filters its [tabledap service](https://data.neracoos.org/erddap/tabledap/documentation.html) offers, and compares both with the same tally of the readings the gauge holds. From the first month that differs on, it asks the same of each day, and then asks only for the readings of the days that differ.

- A reading that reaches the ERDDAP after a rerun has already asked past its time, and one the ERDDAP revises, each change the tally of their day, so the next rerun finds them, wherever they fall.
- The newest reading's spike flag reads 2 until the next reading arrives, since the [QARTOD spike test](https://ioos.github.io/ioos_qc/api/ioos_qc.html#ioos_qc.qartod.spike_test) judges a reading against the ones on either side of it, so its day's tally changes, and the next rerun reads that day again.
- The first run of days reaching past the newest reading held is asked for up to now, from no later than the newest range held ends, and saved as a range of its own, so a day the gauge was silent stays inside a range for a reading the ERDDAP receives late. An earlier day that differs is written into the file already holding it, so each instant is still read from the file fetched last.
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

Each NOAA station's series comes from the [CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) as its six-minute `water_level` product, in meters and GMT, a calendar month at a time, since the API serves at most a month of six-minute data a request. Every month is asked for on the station datum, which the API documents as the original reference all of a station's data is collected to, so a revision of another datum, such as a [new tidal epoch](https://tidesandcurrents.noaa.gov/datum-updates/ntde/) or [NAPGD2022](https://geodesy.noaa.gov/datums/newdatums/FAQNewDatums.shtml) in place of NAVD 88, changes that datum's height in the station catalog rather than any reading held, and `mise run data:catalog -- --check` reports it. The station keeps a directory under `data/gauges/` named for its catalog key (*`data/gauges/NWLON_8418150/`*), holding:

- One Parquet file for each month, named for the instants the month spans, whose footer records the instant it was retrieved, the query, the datum heights the catalog kept then, and the commit of the code that fetched it
- `means.parquet`, the verified monthly mean of every month as the Data API gave it at the last fetch
- `manifest.json`, naming the station, the datum, and the columns each month holds

| **Fetch** | **Asks the Data API For** |
|---|---|
| The first, each under `--refresh`, and any whose `manifest.json` records another request | *Every month a stretch of six-minute water levels reaches into, as the CO-OPS [data inventory](https://opendap.co-ops.nos.noaa.gov/axis/) lists the stretches, gaps left out* |
| Every other | *Each month the inventory lists that the station lacks, that holds a reading past the newest one held, that NOAA has verified since, whose verified monthly mean the Data API gives otherwise than `means.parquet` records, and, at a station NOAA still operates, that holds a reading past the newest verified one the inventory lists* |

- The inventory, rather than the date the metadata API gives for a station's establishment, sets where a series starts, since Portland, established in 1910, holds its first six-minute reading in 1996.
- CO-OPS verifies each month in the month after it, as the Data API's [documentation](https://api.tidesandcurrents.noaa.gov/api/prod/) states (*"January data is verified in February"*), replacing its preliminary readings, so a rerun reads each month past the newest verified reading again, and reads it once more as verified once the inventory's newest verified reading passes it.
- A month holding readings NOAA never verified sits before the newest verified reading, as Bar Harbor's March 2000, Cutler's November 2010, and Seavey Island's June 2020 do, so a rerun leaves it as held.
- NOAA reprocesses verified months after the fact, which changes the verified monthly mean the Data API's `monthly_mean` product gives, a product it serves for up to 200 years in one request. A rerun therefore asks for that product once for each station and reads again each month whose mean differs from the one `means.parquet` recorded, since a month's own six-minute mean differs from NOAA's, which averages hourly heights, by up to a few centimeters, most of all in a month with gaps.
- Wells, which NOAA removed in 2022, keeps its readings from 2021 on preliminary, and its inventory lists nothing past its last reading, so a rerun asks for nothing there.
- A station that has nothing new asks the Data API for nothing, and the fetch says it found nothing new.
- A month the Data API holds no reading for is kept as an empty file wherever the station holds no reading in that month, so a rerun counts it as held, whereas an empty answer for a month holding readings is set aside, since it would otherwise read as their removal.

CO-OPS limits the requests it accepts from one customer while its services are under heavy load, and the Data API's [documentation](https://api.tidesandcurrents.noaa.gov/api/prod/#APIThrottling) names no rate, leaving a caller to find one by trial and error. The fetch therefore sends each request as soon as its station's thread reaches it and backs off only once CO-OPS refuses one. A request the throttle refuses with its 403, whether to the metadata API, the inventory, or the Data API, is sent again through [tenacity](https://tenacity.readthedocs.io/) after a wait that starts at 15 seconds and doubles, lengthened by up to 15 seconds drawn at random and never longer than 2 minutes, until the next wait would end 10 minutes after the first attempt. Those are the exponential backoff with jitter and the overall deadline Google Cloud's [retry strategy](https://docs.cloud.google.com/storage/docs/retry-strategy) sets out. An inventory answer listing no stretch at all is asked again 5 seconds later, twice at most. Every station is fetched at once, oldest month first, and a terminal shows a bar for each station counting its months. A month the Data API refuses, and an inventory answer that is not XML or still lists no stretch, each fail their station with a line of its own, and the next fetch asks again for every month the station still lacks.

### The Snapshot

Fetching every NOAA station's whole record from NOAA takes about 17 minutes, the waits the CO-OPS throttle sets included, so a fetch seeds each NOAA station holding no month from the newest snapshot on the project's `data` release, a plain tar named `gauges-YYYY-MM-DD.tar` for the day it was packed, holding each station's directory under `data/gauges/`, and a fresh clone holds the whole record in seconds.

1. The fetch reads the release with `GH_TOKEN`, then `GITHUB_TOKEN`, then each account [`gh auth status`](https://cli.github.com/manual/gh_auth_status) lists, since the repository is private, and at a terminal offers once to sign in through [`gh auth login --web`](https://cli.github.com/manual/gh_auth_login) where none reads it
2. It downloads the newest snapshot into `data/snapshots/` through [PyGithub](https://pygithub.readthedocs.io/) and checks it against the SHA-256 [digest](https://docs.github.com/en/rest/releases/assets) GitHub lists for the asset
3. It unpacks the snapshot into a staging directory under `data/gauges/` and moves each station's directory into place with one rename, only where the station holds no month and is fetched with the request the directory's `manifest.json` records, so a station the snapshot holds under another request fetches every month from NOAA
4. It asks NOAA for what the snapshot lacks, as a rerun does

Where no snapshot seeds a station, because no login reads the repository, the repository has no `data` release or the release holds no snapshot, the download differs from its digest, GitHub answers with an error, or the snapshot holds none of the stations holding no month with the request each is asked with now, the fetch names why and about how long fetching every month from NOAA takes, and then fetches them.

`mise run data:publish:gauges` packs every NOAA station's directory into a new snapshot under `data/snapshots/`, every entry with no time, owner, or group of its own so the same files always pack into the same bytes, and publishes it on the release, creating the release as a prerelease never marked latest where the repository has none. It refuses to publish, a dry run included, where a station lacks a month its inventory lists, is fetched with another request than the newest snapshot on the release records, or no longer holds a month that snapshot holds, and where the release already holds a snapshot of its name, so a second publish on the day one was published is refused and the next day's replaces it. It uploads the new snapshot before deleting any older one. `mise run data:publish:gauges -- --dry-run` packs and checks the snapshot and sends nothing.

### Two Gauges at a Time

A fetch runs two of the gauges fetched from the ERDDAP at a time, the number of requests the ERDDAP [processes at once from one address](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequestsactive) by default, while every NOAA station is fetched at once beside them.

- A `429` the server answers past its [limit on the requests it accepts](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequests) carries no `Retry-After` header, so the fetch sends the request again up to three times, after no wait, then one second, then two.
- A gauge the server still refuses, or answers with something other than the Parquet file or the CSV table asked for, is named on a line of its own while every other gauge is fetched, and the task then exits 1.

## One Table Whatever the Gauge

`load_series` reads one gauge's series over a span from every range it holds into a table whose columns run the station key, the instant, the elevation above NAVD 88, the one above mean lower low water, the one above the station datum, then every flag and every other column, the same columns in the same order for every gauge.

- A NOAA station's elevation above NAVD 88, or above mean lower low water at Bar Harbor, is worked out as the series is read, from the datum heights the station catalog keeps, so a revision of those heights reaches every reading the station holds at once.
- Each instant reads from the range fetched last among those covering it, so a reading the server revised or removed between two fetches reads as the later fetch answered.
- A column a gauge's source never publishes stays empty rather than absent, so the QARTOD columns stay empty at a NOAA station, and the NOAA columns at every gauge fetched from the ERDDAP.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty.
- Every reading and every flag of one range stay, including two readings at one instant that differ.

## A Series the Stakeholder Provides

The stakeholder may provide a gauge's series as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC and `navd88_meters` under the names the ERDDAP uses, with any flag column beside them under its ERDDAP name and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ones the gauge's source answered with, and the source's readings outside every stretch stay. The stretches are read from the whole file, so one reaching past either end of a span replaces the source's readings up to that end. A fetch of the gauge still has to run, since the loader reads the provided file beside what the source answered.
