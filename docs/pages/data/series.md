# The Gauge Series

Each gauge records the water beneath it, one reading after another, and those readings are what the comparison sets beside each satellite pass. This page follows the series of every gauge in [the station catalog](stations.md) from the service publishing it, through the fetch and the files a clone keeps, to the one table it becomes, whatever gauge it came from.

## Readings and Flags

Every reading pairs an instant with a water surface elevation, and the gauges read at steps of their own, the NOAA stations[^coops2026] and the USGS gauges[^usgs1994] every six minutes, the Greenstream gauges every six or fifteen, the Brown University gauges about once a minute, and a Hohonu gauge anywhere from every half minute to every twelve minutes[^gmri2026]. One gauge's step can change partway through its series, so each reading carries its own instant rather than sitting on a fixed step.

Beside each elevation sit the flags the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality tests set, one column for each test and an aggregate flag summarizing them. The gauge at Scarborough and the USGS gauges publish none, the NOAA stations publish their own in place of QARTOD's, and the Brown University gauge on Lindsey Brook publishes every flag but the flat line test's.

<!-- tidemark-flags -->

Each QARTOD column holds one of these codes on every reading of a gauge whose dataset publishes it.

| **Code** | **Meaning** | **Manual's Name** | **Manual's Definition** |
|---|---|---|---|
| 1 | *Good* | Pass | *"Data have passed critical real-time quality control tests and are deemed adequate for use as preliminary data."* |
| 2 | *Unknown* | Not evaluated | *"Data have not been QC-tested, or the information on quality is not available."* |
| 3 | *Suspect* | Suspect or Of High Interest | *"Data are considered to be either suspect or of high interest to data providers and users. They are flagged suspect to draw further attention to them by operators."* |
| 4 | *Fail* | Fail | *"Data are considered to have failed one or more critical real-time QC checks. If they are disseminated at all, it should be readily apparent that they are not of acceptable quality."* |
| 9 | *Missing* | Missing data | *"Data are missing; used as a placeholder."* |

The manual's name and definition for each code are quoted from Table 2 of the [Manual for Real-Time Oceanographic Data Quality Control Flags](https://doi.org/10.25923/w8y6-d298), version 1.2, which the U.S. Integrated Ocean Observing System published in 2020.

<!-- /tidemark-flags -->

### A NOAA Station's Reading

A NOAA station's reading carries columns of its own beside its instant and its elevation, meaning the standard deviation of the one-second samples behind the elevation, the flags NOAA sets on it, and whether NOAA has verified it, each read as the Data API's [response help page](https://api.tidesandcurrents.noaa.gov/api/prod/responseHelp.html) defines it and listed under [The Series Table](#the-series-table).

NOAA serves each elevation above the station datum, and the series reads it on the datum [the station catalog](stations.md#the-services) names for the station, so Bar Harbor's heights are read above mean lower low water. Each height read is the elevation above the station datum less the catalog's height of that datum above it, worked out as the series is read, so a revision of the catalog's heights reaches every reading the station holds at once. Bar Harbor's heights reach the NAVD 88 column as well, each its height above mean lower low water plus the [NAVD 88 offset](stations.md#the-navd-88-offset) the catalog measures from the station's bench mark `K 22`, worked out the same way.

## Fetching the Series

[`mise run data:fetch:gauges`](../reproduce/tasks.md#data) fetches every gauge's whole series, from its first reading to now. Each NOAA station's comes from the CO-OPS Data API, as [A NOAA Station's Months](#a-noaa-station-s-months) and [The First Fetch](#the-first-fetch) set out, each USGS gauge's from the USGS Water Data API, as [A USGS Gauge's Windows](#a-usgs-gauge-s-windows) sets out, and every other gauge's from the NERACOOS ERDDAP, as the [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) the ERDDAP answers with through [erddapy](https://ioos.github.io/erddapy/). [`tidemark fetch gauges`](../reproduce/commands.md#tidemark-fetch-gauges), the subcommand behind the task, lists its options and what it prints.

### The Ranges on Disk

Each gauge fetched from the ERDDAP keeps a directory under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/`*), holding `series.parquet`, the readings of every range of its series in one file in time order, compressed with `zstd` in place of the Snappy the ERDDAP answers with, keeping every value and column type of its answer, beside a `manifest.json` naming the columns every range carries and, once a rerun replaces a run of days whose tally changed, a `revisions.json` recording the days of each before the newest reading's day, as [The Release](index.md#the-release) sets out.

The footer of `series.parquet` records each range by the instants it starts and ends, and the file is written in groups of 65,536 rows with a page index, so a read of one month skips each group of rows outside it. Its `time` column is delta encoded, and every other column is dictionary encoded except a boolean one, such as `verified`, which Parquet keeps no dictionary for and writes as plain values beside run-length encoded levels (*`PLAIN` and `RLE` in the footer*). A directory that holds one Parquet file for each range instead, named for the instants the range starts and ends, as a release cut before `series.parquet` packs them, reads as the same series, and the next fetch writes its ranges into `series.parquet`.

Beside each range, the footer records the query that asked for it, the instant its answer was retrieved, and the commit of the code that fetched it. Where the readings of a range came from more than one answer, its record lists the others under `answers`, in the order they apply, each naming the part of the range it covers under `range` beside the query, the instant, and the commit of its own, so a reading came from the last answer listed that covers its instant, or else from the query the range itself records. An answer that later ones cover whole is left out. A range held from before a fetch recorded its query carries none of the three, and an answer listed from such a range names its part of the range alone.

| **Fetch** | **Asks the ERDDAP For** |
|---|---|
| The first | *The whole series, from 1970-01-01, the instant ERDDAP counts time from* |
| Every other | *A tally of each month, then of each day from the first month whose tally differs from the gauge's, and the readings of the days that differ* |
| Each under `--refresh` | *The tallies every other fetch asks for, then the whole series* |

The short ranges reruns leave are joined into one range once they span 30 days together or number 30. A gauge's footer therefore records one range for its series up to its first fetch, about one for each month after, and at most 30 for the month since, however often it is fetched. A joined range records no query of its own, and lists the answer of each range it joins under `answers`.

### Catching Up

A rerun asks the ERDDAP how many readings each month or day holds and what each column averages there, through the `orderByCount` and `orderByMean` filters its [tabledap service](https://data.neracoos.org/erddap/tabledap/documentation.html) offers, and compares both with the same tally of the readings the gauge holds. The ERDDAP answers a tally as CSV, since its Parquet response to an `orderBy` filter holds no bytes, and each tally of a whole series runs to a few kilobytes.

- A reading that reaches the ERDDAP late, after a rerun has already asked past its time, changes the tally of its day, and so does a reading the ERDDAP revises, so the next rerun finds either wherever it falls, with no `--refresh` needed.
- The newest reading's spike flag reads 2 until the next reading arrives, since the [QARTOD spike test](https://ioos.github.io/ioos_qc/api/ioos_qc.html#ioos_qc.qartod.spike_test) judges a reading against the ones on either side of it, so its day's tally changes, and the next rerun reads that day again.
- The first run of days reaching past the newest reading held is asked for up to now and saved as a range of its own, so a day the gauge was silent stays inside a range for a reading the ERDDAP receives late. An earlier day that differs is written among the readings already held, so each instant is still read as the last fetch covering it answered, and the range holding it lists that day's answer under `answers`. A day the ERDDAP answers with no reading keeps the readings the gauge holds and the record of the answer they came from, and `revisions.json` records only the runs of days the answer holds readings for.
- The fetch asks for no reading at a gauge whose tallies all agree.

### Revised Readings

The USGS publishes its gauges' readings as [provisional](https://waterdata.usgs.gov/provisional-data-statement/), and a [Water Mission Area policy memorandum](https://water.usgs.gov/water-resources/memos/memo.php?id=452) requires their approval within 150 days, within 240 days, or by June 1 of the following year, by the category of the site. A USGS reading can therefore change long after it was first fetched, and the next rerun reads it again among every reading USGS modified since, as [A USGS Gauge's Windows](#a-usgs-gauge-s-windows) sets out.

### Columns and Failures

- A whole fetch and each join read the columns from the [information table](records.md#erddapvariables) the ERDDAP keeps for the dataset, and every other fetch reads them from `manifest.json`, turning to that table where the server refuses a tally or a query naming them.
- A gauge that publishes other columns than its `manifest.json` names, such as one that starts publishing a flag, is fetched whole again, so every range carries the same columns.
- A fetch or a join that stops partway, or an answer that is not Parquet, leaves the gauge's directory as it stood, so the next fetch asks again.
- A gauge whose dataset holds no reading keeps its series as an empty table, whereas an answer holding no reading leaves the readings a gauge already holds in place, and where no other answer adds one, the gauge's row in the ledger the fetch prints reads `Found`.

### A NOAA Station's Months

Each NOAA station's series comes from the [CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/) as its six-minute `water_level` product, in meters and GMT, a calendar month at a time, since the API serves at most a month of six-minute data a request. Every month is asked for on the station datum, which the API documents as the original reference all of a station's data is collected to, so a revision of another datum, such as a [new tidal epoch](https://tidesandcurrents.noaa.gov/datum-updates/ntde/) or [NAPGD2022](https://geodesy.noaa.gov/datums/newdatums/FAQNewDatums.shtml) in place of NAVD 88, changes that datum's height in the station catalog rather than any [reading held](#a-noaa-station-s-reading). The station keeps a directory under `data/gauges/` named for its catalog key (*`data/gauges/NWLON_8418150/`*), holding:

- `series.parquet`, the readings of every month in one file in time order, written as [The Ranges on Disk](#the-ranges-on-disk) sets out, whose footer records each month by the instants it spans, beside the instant it was retrieved, the query, the datum heights the catalog kept then, and the commit of the code that fetched it
- [`means.parquet`](#means-parquet), the verified monthly mean of every month as the Data API gave it at the last fetch, encoded as `series.parquet` is
- `manifest.json`, naming the station, the datum, and the columns each month holds
- `revisions.json`, each month a fetch replaced once NOAA verified it or revised its verified monthly mean, where a fetch has replaced any
- An `air` directory, holding a `series.parquet` of its own for the months of the Data API's six-minute `air_temperature` product in degrees Celsius beside a `manifest.json` of its own

| **Fetch** | **Asks the Data API For** |
|---|---|
| The first, each under `--refresh`, and any whose `manifest.json` records another request | *Every month a stretch of six-minute water levels reaches into, as the CO-OPS [data inventory](https://opendap.co-ops.nos.noaa.gov/axis/) lists the stretches, gaps left out* |
| Every other | *Each month the inventory lists that the station lacks, that holds a reading past the newest one held, that NOAA has verified since, whose verified monthly mean the Data API gives otherwise than `means.parquet` records, and, at a station NOAA still operates, that holds a reading past the newest verified one the inventory lists* |

- The inventory, rather than the date the metadata API gives for a station's establishment, sets where a series starts, since Portland, established in 1910, holds its first six-minute reading in 1996.
- CO-OPS verifies each month in the month after it, replacing its preliminary readings, as the Data API's [documentation](https://api.tidesandcurrents.noaa.gov/api/prod/) states, so a month past the newest verified reading is read again, and once more as verified once the inventory's newest verified reading passes it.
- A month holding readings NOAA never verified sits before the newest verified reading, as Bar Harbor's March 2000, Cutler's November 2010, and Seavey Island's June 2020 do, so a rerun leaves it as held.
- NOAA reprocesses verified months after the fact, changing the verified monthly mean the Data API's `monthly_mean` product gives for up to 200 years in one request, so a rerun asks for that product once per station and compares each month's mean with the one `means.parquet` recorded, since a month's own six-minute mean differs from NOAA's, which averages hourly heights, by up to a few centimeters, most of all in a month with gaps.
- Wells, which NOAA has [removed](stations.md#the-noaa-stations), keeps its readings from 2021 on preliminary, and its inventory lists nothing past its last reading, so a rerun asks for no month there.
- At a station with nothing new, the fetch asks the Data API for the station's monthly means alone.
- The fetch asks for the station's air temperature after its water levels, every month a stretch of air temperatures in the inventory reaches into on the first fetch and under `--refresh`, and otherwise each such month the `air` directory lacks or that holds a reading past its newest one, so a month of air temperature held before the newest reading is never read again short of `--refresh`, whatever NOAA revises in it.
- A month the Data API holds no reading for is recorded in the footer as a month holding none wherever the station holds no reading in that month, so a rerun counts it as held, whereas an empty answer for a month holding readings is set aside, since it would otherwise read as their removal.

### The First Fetch

Fetching every NOAA station's whole record takes about 12 minutes, including the waits after each refusal of [the CO-OPS throttle](#the-co-ops-throttle), so each release carries every station's months as they stood when the release was cut, and a fetch seeds from the newest one carrying them first, whereas a rerun asks NOAA only for the months a station lacks or NOAA has changed.

- Except under `--refresh`, the fetch seeds each month a station lacks from the newest release carrying the stations' tar, wherever the release records the request the station is fetched with, as [`tidemark fetch gauges`](../reproduce/commands.md#tidemark-fetch-gauges) sets out. The seed leaves the station's months in `series.parquet` alone, whether the release or the station kept a file for each month, and an error partway leaves the station's directory as it stood.
- [`tidemark fetch gauges`](../reproduce/commands.md#tidemark-fetch-gauges) names how many months it seeded from which release, or why it seeded none, such as a `gh` holding no login that reads the private repository, then asks NOAA for what is left.
- The fetch first prints about how long the months it asks NOAA for take, once the seed leaves any station short or under `--refresh`.

### The CO-OPS Throttle

CO-OPS limits the requests it accepts from one customer while its services are under heavy load, and the Data API's [documentation](https://api.tidesandcurrents.noaa.gov/api/prod/#APIThrottling) names no rate. The fetch therefore sends every month of every station at once and lets each refusal set the pace of the host that refused it, which every request to that host shares, whether to the metadata API, the inventory, or the Data API.

- A refusal, meaning the throttle's 403, a 429 other than the USGS's, a 500, 502, 503, or 504, an answer slower than the timeout, a body cut short, a dropped connection, or an inventory answer listing no stretch, halves how many requests the host takes at once.
- A refusal also closes the host for a wait drawn at random between none and a window that starts at 1 second and doubles with each refusal since the host last answered, up to 2 minutes, lengthened by any `Retry-After` the refusal carries.
- Each round of answers lets the host take one more request at once, which beside the halving is the congestion avoidance [RFC 5681](https://www.rfc-editor.org/rfc/rfc5681) sets out for TCP, and the wait is the full jitter [tenacity](https://tenacity.readthedocs.io/) documents for uncoordinated clients contending for a shared resource.
- A refused request is sent again through tenacity once its host reopens, up to 10 attempts in all, or until the host has answered nothing for 10 minutes, when its last refusal raises. Every refusal beside the throttle's 403 and the inventory's empty answer is a transient error Google Cloud's [retry strategy](https://docs.cloud.google.com/storage/docs/retry-strategy) names, whereas the deadline counts from the host's last answer rather than from the request's first attempt.

Each month in flight holds a thread, a connection, and the file it writes, so the fetch lifts its process's limit on open files to the count of months in flight, up to the system's hard limit, and keeps each station's months oldest first, whatever order their answers land in. An inventory answer listing no stretch is asked again once the host reopens, as a refused request is, and a month the Data API refuses, or an inventory answer that is not XML or still lists no stretch, fails its station, so the next fetch asks again for every month the station still lacks.

### ERDDAP Request Limits

A fetch runs every gauge fetched from the ERDDAP at once, beside every NOAA station, and leaves the ERDDAP's own limits to set the pace, since the server [processes two requests at once from one address](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequestsactive) by default and queues the rest. A `429` the server answers past its [limit on the requests it accepts](https://erddap.github.io/docs/server-admin/datasets#ipaddressmaxrequests) carries no `Retry-After` header and narrows the ERDDAP's pace as any refusal narrows its host's, and a gauge the server still refuses fails alone while every other gauge is fetched.

### A USGS Gauge's Windows

Each USGS gauge's series comes from the [USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/) as the gage height its monitoring location publishes under parameter `00065`, in feet, from the `continuous` collection, which answers a query in pages of GeoJSON, each naming the address of the next. Its directory under `data/gauges/` (*`data/gauges/USGS_tide_Hallowell_ME/`*) holds `series.parquet`, the readings of every range of its series in one file in time order, written as [The Ranges on Disk](#the-ranges-on-disk) sets out, beside a `manifest.json` naming the monitoring location, the altitude of its gage datum above NAVD 88, and the columns each range holds, so a gage datum USGS changes fetches the series whole again. Each elevation is the gage height plus that altitude, converted at 0.3048 meters to the international foot, the one foot the [Federal Register notice](https://www.govinfo.gov/content/pkg/FR-2020-10-05/html/2020-21902.htm) at 85 FR 62698 left in use once the U.S. survey foot was deprecated on 2022-12-31. At Camp Ellis, whose gage datum no survey set, the series reads each elevation instead as the gage height in meters plus the [NAVD 88 offset](stations.md#the-navd-88-offset) the station catalog takes from that altitude, worked out as the series is read, so a catalog rebuilt on a changed altitude reaches every reading the gauge holds at once.

| **Fetch** | **Asks the Water Data API For** |
|---|---|
| The first, each under `--refresh`, and any whose `manifest.json` records another request | *The whole record from the first reading the series' metadata names, in windows of at most 1,100 days, the longest `time` the collection accepts, every window sent at once and each kept as a range of its own once every window lands* |
| Every other | *Every reading USGS modified after the newest modification the gauge holds, across the whole record, kept as one range* |

- A range keeps each reading's `last_modified`, and where two ranges hold one instant the series reads the reading USGS modified last, so `series.parquet` keeps a revised reading beside the reading it revises.
- Since two ranges can hold a reading at one instant, a USGS gauge's `series.parquet` names the range each reading came from in a `range` column, as the footer writes that range, so a gauge that takes some of a release's ranges takes the readings of those ranges alone, and no read of the series carries the column. A `series.parquet` that names no range the footer records for one of its readings still reads as its own gauge's series, whereas a gauge seeded from a release holding such a file takes no range from that release, and fetches its whole record from USGS instead.
- A whole fetch that stops partway keeps no window and leaves every range the gauge held in place, so a gauge holding none asks for its whole record again on the next fetch.
- Except under `--refresh`, a gauge holding no range or recording another request first takes each range and the `revisions.json` the newest release holds for it under the same request, as [The First Fetch](#the-first-fetch) sets out for the NOAA stations.
- The footer records, for each range, the instant it was retrieved, the query, and the commit of the code that fetched it, as it does for a NOAA month.
- A reading USGS removes returns no modification, so it stays as held until a fetch under `--refresh` reads the whole record again.
- Once a fetch of a gauge holding readings saves a reading USGS modified after the newest modification the gauge held, a `revisions.json` beside the `manifest.json` records each run of days holding one before the newest reading's day, as [The Release](index.md#the-release) sets out.

### USGS Request Limits

The API accepts a limited number of requests an hour from each address sending no API key, the number its `X-RateLimit-Limit` header names, and a [key](../reproduce/clone.md#save-a-usgs-key) raises that limit. Past that limit, the API refuses with a `429` whose `Retry-After` header names the seconds until the limit resets, which can run to an hour, so the fetch sends no such request again and fails the gauge, naming when to rerun. A `403` rejecting a key fails the gauge at once as well, naming where the key came from. Every request counts against the limit, and a whole fetch of every USGS gauge asks for about a hundred pages. The API can also leave a request unanswered past the session's timeout, cut its answer off partway, or drop the connection. Such a page is a refusal like any other, so it narrows the API's pace and is sent again from its own address once the host reopens, as [The CO-OPS Throttle](#the-co-ops-throttle) sets out for every host. A fetch runs every USGS gauge at once beside every other gauge, and every window of a whole fetch at once, leaving the API's own refusals to set the pace.

## The Stakeholder's Series

The project's stakeholder, the Coastal Dynamics Lab at the Gulf of Maine Research Institute, may provide a gauge's series as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC, `navd88_meters`, and any flag column under the names the ERDDAP uses, and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ones the gauge's source answered with, and the source's readings outside every stretch stay. The stretches are read from the whole file, so one reaching past either end of a span replaces the source's readings up to that end. A fetch of the gauge still has to run, since the loader reads the provided file beside what the source answered.

## The Series Table

`load_series` reads one gauge's series over a span from every range it holds into one table, carrying the columns below in the same order for every gauge.

- Each instant reads from the range fetched last among those covering it, except at a USGS gauge, which reads the reading USGS modified last, so a reading the server revised or removed between two fetches reads as the later fetch answered, though a reading USGS removes stays until a `--refresh`.
- A column a gauge's source never publishes stays empty rather than absent, so the QARTOD columns stay empty at a NOAA station, the NOAA columns at every gauge fetched from the ERDDAP, and the USGS columns at every gauge but a USGS one.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty.
- Every reading and every flag of one range stay, including two readings at one instant that differ.

[`mise run docs:render`](../reproduce/tasks.md#docs) writes the table's columns below from `SeriesSchema`, those of the monthly means a NOAA station's fetch records from `MeansSchema`, and those of its air temperature from `AirSchema`.

<!-- tidemark-tables-series -->

| **Column** | **Holds** |
|---|---|
| `station` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `time` | *The instant the reading was taken, in UTC* |
| `navd88_meters` | *The water surface elevation in meters above NAVD 88, as the network publishes it, at a NOAA station as worked out from its elevation above the station datum, or at a USGS gauge as its gage height plus the altitude of its gage datum, and at a gauge without a surveyed NAVD 88 tie as its elevation above its datum plus the NAVD 88 offset the station catalog measures* |
| `mllw_meters` | *The water surface elevation of a NOAA station without a NAVD 88 tie, in meters above mean lower low water, worked out from its elevation above the station datum* |
| `stnd_meters` | *The water surface elevation a NOAA station publishes, in meters above its station datum* |
| `coops_flat_tolerance` | *The NOAA flag set to 1 where the reading exceeded the flat tolerance limit* |
| `coops_height_limit` | *The NOAA flag set to 1 where the reading exceeded the maximum or the minimum water level height expected at the station* |
| `coops_outliers_or_inferred` | *How many of the one-second samples behind a preliminary NOAA reading fall outside three standard deviations of their mean, or on a verified one, 1 where NOAA inferred the value* |
| `coops_rate_of_change` | *The NOAA flag set to 1 where the reading exceeded the rate of change tolerance limit* |
| `gage_feet` | *The gage height a USGS gauge publishes, in feet above the gage datum, the altitude its monitoring location records* |
| `navd88_meters_qartod_flat_line_test` | *The QARTOD flag the flat line test set on the reading* |
| `navd88_meters_qartod_gross_range_test` | *The QARTOD flag the gross range test set on the reading* |
| `navd88_meters_qartod_rate_of_change_test` | *The QARTOD flag the rate of change test set on the reading* |
| `navd88_meters_qartod_spike_test` | *The QARTOD flag the spike test set on the reading* |
| `qartod_qc_rollup` | *The aggregate QARTOD flag, which summarizes the flags the tests set on the reading* |
| `sigma_meters` | *The standard deviation of the one-second samples behind a NOAA reading, in meters* |
| `usgs_qualifiers` | *The codes USGS qualifies a reading with, such as FORCEINTERPOLATION, which stays empty where USGS gives none* |
| `verified` | *Whether the agency has verified the reading, which stays empty where the gauge's source publishes no such status* |

### `means.parquet`

The verified monthly mean water levels NOAA's CO-OPS Data API gives for one NOAA station, one row per month, which `means.parquet` in the station's directory records.

| **Column** | **Holds** |
|---|---|
| `msl` | *The month's mean sea level, in meters above the station datum* |
| `time` | *The month's first instant, in UTC* |

### `air`

The air temperature one NOAA station records, one row per reading, as NOAA's CO-OPS Data API gives its six-minute `air_temperature` product, which the `air` directory beside the station's water levels holds, the value staying empty where the API writes none.

| **Column** | **Holds** |
|---|---|
| `station` | *A [shared key](index.md#the-shared-key) the tables join on* |
| `air_celsius` | *The air temperature at the station, in degrees Celsius* |
| `coops_maximum` | *The NOAA flag set to 1 where the reading exceeded the maximum expected air temperature* |
| `coops_minimum` | *The NOAA flag set to 1 where the reading exceeded the minimum expected air temperature* |
| `coops_rate_of_change` | *The NOAA flag set to 1 where the reading exceeded the rate of change tolerance limit* |
| `time` | *The instant the reading was taken, in UTC* |

<!-- /tidemark-tables-series -->

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API and Metadata API." <https://tidesandcurrents.noaa.gov/web_services_info.html>.

[^usgs1994]: United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>.

[^gmri2026]: Gulf of Maine Research Institute & Brown University 2026. "NERACOOS ERDDAP." *Northeastern Regional Association of Coastal Ocean Observing Systems*. <https://data.neracoos.org/erddap/>.
