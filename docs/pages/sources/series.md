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

`mise run data:gauges` fetches every gauge's record from 2023-03-27, the date of the first pass in the Surface Water and Ocean Topography (*SWOT*) [collection](https://doi.org/10.5067/SWOT-SSH-D) the project reads, through 2026-08-31, asking the ERDDAP for its [Parquet response](https://data.neracoos.org/erddap/tabledap/documentation.html) through [erddapy](https://ioos.github.io/erddapy/). Naming gauges after `--` fetches those alone.

- Each gauge and span lands in a directory of its own under `data/gauges/` (*`data/gauges/Hohonu_tide_Bath_ME/2023-03-27--2026-08-31/`*), holding the file the server answered with beside a `manifest.json` recording the request, so fetching a second span of a gauge leaves the first in place.
- A rerun asks the ERDDAP which columns each gauge publishes and keeps every directory whose request is unchanged, so only a gauge or a span no earlier fetch finished is downloaded.
- A span the ERDDAP holds no reading for, such as the months before a gauge joined the network, is kept as an empty table, since the server answers such a query with an error naming it rather than with a file.

## One Table Whatever the Gauge

`load_series` reads one gauge's record over a span into a table whose columns run the station key, the instant, the elevation, then every flag column, the same columns in the same order for every gauge.

- A flag column a gauge never published stays empty rather than absent.
- The ERDDAP sometimes repeats the first reading of a month, every column alike, and the table keeps one.
- An elevation the server wrote as its fill value, which marks a missing reading, reads as empty, so an average over the series skips it.
- Every reading and every flag stay, including two readings at one instant that differ.

## A Record the Stakeholder Provides

The stakeholder may provide a gauge's record as a file, above all for the months before the gauge joined the ERDDAP. Place it at `data/provided/gauges/<station>.parquet`, named for the gauge's key in the [station catalog](stations.md), carrying `time` in UTC and `navd88_meters` under the names the ERDDAP uses, with any flag column beside them under its ERDDAP name and no other column. Across each stretch of its readings, meaning readings no more than an hour apart, the file's readings replace the ERDDAP's, and the ERDDAP's readings outside every stretch stay. A fetch still has to run for the span, since the loader reads the provided file beside what the ERDDAP answered.
