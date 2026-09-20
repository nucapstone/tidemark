# The Service Records

Every request ***Tidemark*** sends to a public service is answered in that service's own shape, and the package reads each answer through a typed record, a [Pydantic](https://docs.pydantic.dev/) model that names the fields it expects and refuses a response that lacks one. A service that renames a field therefore stops a rebuild with an error naming the field, rather than writing an empty column into the [station table](../sources/stations.md).

Each service that answers the catalog reads through a record of its own, and [Inside the Station Catalog](../sources/stations.md#the-services) says what each one is for.

| **Service** | **Records** | **Documented At** |
|---|---|---|
| The NERACOOS ERDDAP | `ErddapCatalog`, `ErddapDataset`, `ErddapVariables` | The [ERDDAP documentation](https://data.neracoos.org/erddap/information.html) on its `allDatasets` table and its `info` responses |
| NOAA CO-OPS | `CoopsRoster`, `CoopsEntry`, `CoopsStation` | The [CO-OPS Metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) |
| The Hohonu dashboard | `HohonuStation`, `HohonuSensor` | No published interface, since the record reads the data a station's [dashboard page](https://dashboard.hohonu.io/) embeds |

A record keeps only the fields the catalog reads and ignores the rest of a response, so a service that adds a field changes nothing here. Where a service spells a field differently from the name the package gives it, the meaning says so, because that spelling is what a reader will find in the raw response.

## The Records

Each section below is written from the record's own declaration, the sentence beneath a heading from the record's docstring and each row from a field's.

<!-- tidemark-records -->

### `CoopsEntry`

One station in the CO-OPS listing, which reports only the stations NOAA still operates.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `identifier` | text | *The station id NOAA files this gauge under, which the listing spells `id`* |
| `state` | text or empty | *The two-letter state code the listing carries, which is absent where the listing files none* |

### `CoopsRoster`

The CO-OPS listing of every water level station NOAA still operates.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `stations` | list of `CoopsEntry` | *Every water level station the listing returned, with one entry for each* |

### `CoopsStation`

One NOAA reference station, read out of the `stations` list that wraps it and the details block that `expand` folds into the same response.

| **Field** | **Holds** | **Meaning** |
|---|---|---|
| `latitude` | number | *Where the station sits in degrees north, which the response spells `lat`* |
| `longitude` | number | *Where the station sits in degrees east, which the response spells `lng`* |
| `identifier` | text | *The station id NOAA files this gauge under, read from the first entry of the response's `stations` list* |
| `name` | text | *The place the station sits, as NOAA names it* |
| `retired` | date or empty | *The date NOAA removed the station, which stays empty while it operates* |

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
| `latitude` | number | *Where the gauge sits in degrees north, read from the embedded page data* |
| `longitude` | number | *Where the gauge sits in degrees east, read from the embedded page data* |
| `sensors` | list of `HohonuSensor` | *Every sensor installed at the gauge, which the page data spells `installation_sensors`* |

<!-- /tidemark-records -->
