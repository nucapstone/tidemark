# The Service Records

Every request ***Tidemark*** sends to a public service is answered in that service's own shape, and the package reads each answer through a typed record, a [Pydantic](https://docs.pydantic.dev/) model that names the fields it expects and refuses a response that lacks one. A service that renames a field therefore stops a rebuild with an error naming the field, rather than writing an empty column into the [station table](../sources/stations.md).

Each service that answers the catalog or the gauge fetch reads through a record of its own, and [Inside the Station Catalog](../sources/stations.md#the-services) and [The Gauge Series](../sources/series.md#a-noaa-station-s-months) say what each one is for.

| **Service** | **Records** | **Documented At** |
|---|---|---|
| The NERACOOS ERDDAP | `ErddapCatalog`, `ErddapDataset`, `ErddapVariables` | The [ERDDAP documentation](https://data.neracoos.org/erddap/information.html) on its `allDatasets` table and its `info` responses |
| NOAA CO-OPS | `CoopsRoster`, `CoopsEntry`, `CoopsStation`, `CoopsInventory`, `CoopsStretch` | The [CO-OPS Metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/), and the [CO-OPS web services](https://opendap.co-ops.nos.noaa.gov/axis/) listing the Water Level/Met Data Inventory the last two read |
| The Hohonu dashboard | `HohonuStation`, `HohonuSensor` | No published interface, since the record reads the data a station's [dashboard page](https://dashboard.hohonu.io/) embeds |

A record keeps only the fields the catalog or a fetch reads and ignores the rest of a response, so a service that adds a field changes nothing here. Where a service spells a field differently from the name the package gives it, the meaning says so, because that spelling is what a reader will find in the raw response.

## The Records

Each section below is written from the record's own declaration, the sentence beneath a heading from the record's docstring and each row from a field's.

<!-- tidemark-records -->

### `CoopsEntry`

One station in the CO-OPS listing, which reports only the stations NOAA still operates.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `identifier` | text | *The station id NOAA files this gauge under, which the listing spells `id`* |
| `state` | text or empty | *The two-letter state code the listing carries, which is absent where the listing files none* |

### `CoopsInventory`

Every stretch of readings one NOAA station holds, as the CO-OPS Water Level/Met Data Inventory lists them, naming the first and the last reading of each unbroken stretch.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `stretches` | list of `CoopsStretch` | *Every stretch the inventory lists, one for each `parameter` element* |

### `CoopsRoster`

The CO-OPS listing of every water level station NOAA still operates.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `stations` | list of `CoopsEntry` | *Every water level station the listing returned, with one entry for each* |

### `CoopsStation`

One NOAA station, read out of the `stations` list that wraps it and the details and datums blocks that `expand` folds into the same response.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `latitude` | number | *Where the station sits in degrees north, which the response spells `lat`* |
| `longitude` | number | *Where the station sits in degrees east, which the response spells `lng`* |
| `accepted` | date or empty | *The date CO-OPS accepted the station's datum heights, which stays empty where the datums block names none* |
| `datums` | map from text to number or empty | *The height of every datum the station's datum table lists above the station datum, keyed by its name, such as `MLLW` or `NAVD88`, read from the `datums` list inside the response's `datums` block* |
| `epoch` | text | *The years the station's tidal datums average over, such as `1983-2001`* |
| `identifier` | text | *The station id NOAA files this gauge under, read from the first entry of the response's `stations` list* |
| `name` | text | *The place the station sits, as NOAA names it* |
| `retired` | date or empty | *The date NOAA removed the station, which stays empty while it operates* |
| `units` | text | *The unit the datums block gives every height in, which the request sets to meters* |

### `CoopsStretch`

One unbroken stretch of one kind of reading a NOAA station holds, as the CO-OPS data inventory lists it.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `first` | date-time | *The instant of the stretch's first reading, to the minute in UTC* |
| `last` | date-time | *The instant of the stretch's last reading, to the minute in UTC* |
| `name` | text | *What the stretch holds, such as `Verified 6-Minute Water Level`* |

### `ErddapCatalog`

Every dataset the NERACOOS ERDDAP publishes a water level for, read from `allDatasets`, the table the server keeps about its own holdings.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `datasets` | list of `ErddapDataset` | *Every dataset the `allDatasets` table returned, with one entry for each* |

### `ErddapDataset`

One tide dataset as the NERACOOS ERDDAP's `allDatasets` table describes it.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `latitude` | number | *Where the gauge sits in degrees north, which the listing spells `minLatitude`* |
| `longitude` | number | *Where the gauge sits in degrees east, which the listing spells `minLongitude`* |
| `institution` | text | *The organization the server's listing names for the dataset, which the catalog records as the gauge's operator* |
| `title` | text | *The dataset's title, from which the record reads the gauge's place name and, together with the id, its state* |
| `identifier` | text | *The dataset id the server files this gauge under, which the listing spells `datasetID`* |

### `ErddapVariables`

The variables and attributes one ERDDAP dataset publishes, read from the information table the server keeps for it.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `columns` | list of text | *The column names of the information table, read from `table.columnNames`* |
| `rows` | list of list of text | *Every row of the information table, each a list of cells in the order `columns` gives* |

### `HohonuSensor`

One water level sensor the Hohonu dashboard lists against a gauge.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `sensor_type` | text | *How this sensor measures the water, in the dashboard's own wording* |

### `HohonuStation`

One gauge's sensors and position as the Hohonu dashboard holds them, which is the only public source naming whether a gauge measures by ultrasound or by radar.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `latitude` | number | *Where the gauge sits in degrees north* |
| `longitude` | number | *Where the gauge sits in degrees east* |
| `sensors` | list of `HohonuSensor` | *Every sensor installed at the gauge, which the page data spells `installation_sensors`* |

### `UsgsLocation`

One USGS monitoring location, as a feature of the API's `monitoring-locations` collection describes it, whose altitude is the gage datum a USGS gauge's gage height is measured above.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `latitude` | number | *Where the location sits in degrees north, the second coordinate of the feature's point* |
| `longitude` | number | *Where the location sits in degrees east, the first coordinate of the feature's point* |
| `accuracy` | number or empty | *How far the altitude may be off in feet, which the collection documents as half the contour interval for an altitude read off a map* |
| `altitude` | number or empty | *The altitude of the location in feet above `vertical_datum`, which is empty where USGS records none* |
| `identifier` | text | *The monitoring location id, the agency code and the site number joined by a hyphen, such as `USGS-01049505`* |
| `method` | text or empty | *How USGS set the altitude, such as `Interpolated from Digital Elevation Model`* |
| `site_type` | text | *The hydrologic setting the collection names for the location, such as `Tidal stream` or `Estuary`* |
| `vertical_datum` | text or empty | *The datum the altitude is referenced to, which the collection spells `NAVD88` for NAVD 88* |

### `UsgsLocations`

The USGS monitoring locations inside one box, as features of the API's `monitoring-locations` collection.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `locations` | list of `UsgsLocation` | *Every location the box holds, which the collection lists as `features`* |

### `UsgsPage`

One page of the gage heights the API's `continuous` collection answers a query with, beside the address of the next page, where the query holds more readings than one page carries.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `following` | text or empty | *The address of the next page, which the page's `links` name under the relation `next`, and which is empty on the last page* |
| `readings` | list of map from text to text or list of text or empty | *The properties of every reading the page carries, one for each of the page's `features`* |

### `UsgsTimeSeries`

The gage heights one USGS monitoring location records at its own interval, as the API's `time-series-metadata` collection describes the series whose statistic is `00011`, the code USGS gives a series of individual points.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `begin` | date-time or empty | *The instant of the series' first reading, which is empty where the location records no such series* |

<!-- /tidemark-records -->
