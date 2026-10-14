# The Data Tables

Every table holding the data ***Tidemark*** keeps is checked against a schema wherever the package reads or writes it, and that schema declares each column once, with the sentence saying what the column holds. This page sets those columns out by name, one section for each kind of data the [Data Sources](../sources/index.md) overview names, whereas that overview says where the data in each table comes from.

## The Station Catalog

`src/tidemark/gauges/stations.parquet` holds one row per gauge, and [Inside the Station Catalog](../sources/stations.md) sets out which service fills which of its columns. `mise run docs:render` writes the table below from `StationSchema`, beside the service that fills each column.

<!-- tidemark-tables-catalog -->

| **Column** | **Holds** | **Filled From** |
|---|---|---|
| `station` | *The key every step reads a gauge by* | The ERDDAP and CO-OPS |
| `anchor` | *Whether an agency has already established this gauge's vertical reference* | The operator |
| `coops_id` | *The NOAA station id, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `datum` | *The vertical datum this gauge's water levels are read on, meaning the surface that counts as zero height* | The ERDDAP and CO-OPS |
| `datum_accepted` | *The date CO-OPS accepted the NOAA station's datum heights, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `datum_epoch` | *The years the NOAA station's tidal datums average over, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `hohonu` | *The Hohonu dashboard station the sensor type is read from, which stays empty where a gauge has none* | The previous table |
| `latitude` | *Where the gauge sits in degrees north, inside Maine's extent* | The ERDDAP and CO-OPS |
| `longitude` | *Where the gauge sits in degrees east, inside Maine's extent* | The ERDDAP and CO-OPS |
| `mllw_stnd_m` | *The height of mean lower low water in meters above the NOAA station's station datum* | CO-OPS |
| `name` | *The place the gauge sits* | The ERDDAP and CO-OPS |
| `navd88_stnd_m` | *The height of NAVD 88 in meters above the NOAA station's station datum, which stays empty where the station has no NAVD 88 tie* | CO-OPS |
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

<!-- /tidemark-tables-catalog -->

## The Gauge Series

Each gauge's series holds one row per reading under `data/gauges/`, as [The Gauge Series](../sources/series.md) sets out. `mise run docs:render` writes its columns from `SeriesSchema`, the codes a QARTOD column holds from `QartodFlag`, each named as the NERACOOS ERDDAP names it beside the name and the definition the manual on QARTOD's flags gives it, and the monthly means a NOAA station's fetch records from `MeansSchema`.

<!-- tidemark-tables-series -->

| **Column** | **Holds** |
|---|---|
| `station` | *Which gauge a row is about, named as the station catalog files it* |
| `time` | *The instant the reading was taken, in UTC* |
| `navd88_meters` | *The water surface elevation in meters above NAVD 88, as the network publishes it or, at a NOAA station, as worked out from its elevation above the station datum* |
| `mllw_meters` | *The water surface elevation of a NOAA station without a NAVD 88 tie, in meters above mean lower low water, worked out from its elevation above the station datum* |
| `stnd_meters` | *The water surface elevation a NOAA station publishes, in meters above its station datum* |
| `coops_flat_tolerance` | *The NOAA flag set to 1 where the reading exceeded the flat tolerance limit* |
| `coops_height_limit` | *The NOAA flag set to 1 where the reading exceeded the maximum or the minimum water level height expected at the station* |
| `coops_outliers_or_inferred` | *How many of the one-second samples behind a preliminary NOAA reading fall outside three standard deviations of their mean, or on a verified one, 1 where NOAA inferred the value* |
| `coops_rate_of_change` | *The NOAA flag set to 1 where the reading exceeded the rate of change tolerance limit* |
| `navd88_meters_qartod_flat_line_test` | *The QARTOD flag the flat line test set on the reading* |
| `navd88_meters_qartod_gross_range_test` | *The QARTOD flag the gross range test set on the reading* |
| `navd88_meters_qartod_rate_of_change_test` | *The QARTOD flag the rate of change test set on the reading* |
| `navd88_meters_qartod_spike_test` | *The QARTOD flag the spike test set on the reading* |
| `qartod_qc_rollup` | *The aggregate QARTOD flag, which summarizes the four tests' flags on the reading* |
| `sigma_meters` | *The standard deviation of the one-second samples behind a NOAA reading, in meters* |
| `verified` | *Whether the agency has verified the reading, which stays empty where the gauge's source publishes no such status* |

<!-- tidemark-flags -->

Each QARTOD column above holds one of these codes on every reading of a gauge whose dataset publishes it.

| **Code** | **Meaning** | **Manual's Name** | **Manual's Definition** |
|---|---|---|---|
| 1 | *Good* | Pass | *"Data have passed critical real-time quality control tests and are deemed adequate for use as preliminary data."* |
| 2 | *Unknown* | Not evaluated | *"Data have not been QC-tested, or the information on quality is not available."* |
| 3 | *Suspect* | Suspect or Of High Interest | *"Data are considered to be either suspect or of high interest to data providers and users. They are flagged suspect to draw further attention to them by operators."* |
| 4 | *Fail* | Fail | *"Data are considered to have failed one or more critical real-time QC checks. If they are disseminated at all, it should be readily apparent that they are not of acceptable quality."* |
| 9 | *Missing* | Missing data | *"Data are missing; used as a placeholder."* |

The manual's name and definition for each code are quoted from Table 2 of the [Manual for Real-Time Oceanographic Data Quality Control Flags](https://doi.org/10.25923/w8y6-d298), version 1.2, which the U.S. Integrated Ocean Observing System published in 2020.

<!-- /tidemark-flags -->

### `means.parquet`

The verified monthly mean water levels NOAA's CO-OPS Data API gives for one NOAA station, one row per month, which `means.parquet` in the station's directory records.

| **Column** | **Holds** |
|---|---|
| `msl` | *The month's mean sea level, in meters above the station datum* |
| `time` | *The month's first instant, in UTC* |

<!-- /tidemark-tables-series -->

## The Samples

`samples.parquet` holds one row per SWOT sample within reach of a gauge, beside the passes under `data/swot/`, as [The Samples Table](../sources/swot.md#the-samples-table) sets out. `mise run docs:render` writes its columns from `SampleSchema`.

<!-- tidemark-tables-samples -->

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *Which repeat of SWOT's ground track a row comes from* |
| `pass_number` | *Which pass a row comes from, a number it keeps every cycle* |
| `ancillary_surface_classification_flag` | *The surface type a map built from MODIS and GlobCover gives the sample* |
| `crid` | *The composite release identifier naming the processing software and inputs that produced the pass* |
| `cross_track_distance` | *The distance in meters from the satellite's nadir track, negative on its left side* |
| `dac` | *The dynamic atmospheric correction in meters, the sea surface's response to air pressure and wind* |
| `distance_to_coast` | *The distance in meters along the surface to the nearest coast* |
| `dynamic_ice_flag` | *Whether ice is likely at the sample* |
| `ellipsoid_flattening` | *The flattening of the ellipsoid every height is measured above* |
| `ellipsoid_semi_major_axis` | *The equatorial radius in meters of the ellipsoid every height is measured above* |
| `height_cor_xover` | *The crossover correction in meters, which the product computes and adds to no height* |
| `height_cor_xover_qual` | *The quality of the crossover correction* |
| `internal_tide_hret` | *The coherent internal tide in meters* |
| `latitude` | *Where the sample sits in degrees north* |
| `load_tide_fes` | *The load tide in meters, whose short-period part `ocean_tide_fes` already includes* |
| `longitude` | *Where the sample sits in degrees east, from -180 to 180* |
| `mean_sea_surface_cnescls` | *The mean sea surface in meters above the ellipsoid* |
| `ocean_tide_fes` | *The ocean tide in meters, including the short-period load tide and the long-period equilibrium tide* |
| `ocean_tide_non_eq` | *The long-period tide in meters that the equilibrium tide leaves out* |
| `pole_tide` | *The pole tide in meters* |
| `rain_flag` | *Whether rain is likely at the sample* |
| `solid_earth_tide` | *The solid Earth tide in meters* |
| `ssh_karin` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by the radiometer and for the sea state bias by the product's first correction* |
| `ssh_karin_2` | *The sea surface height in meters above the ellipsoid, corrected for the wet troposphere by a weather model and for the sea state bias by the product's second correction* |
| `ssh_karin_2_qual` | *The bit mask naming what lowered the quality of `ssh_karin_2`* |
| `ssh_karin_2_quality` | *The quality band `ssh_karin_2_qual` falls in* |
| `ssh_karin_qual` | *The bit mask naming what lowered the quality of `ssh_karin`* |
| `ssh_karin_quality` | *The quality band `ssh_karin_qual` falls in* |
| `ssh_karin_uncert` | *The one-sigma random error in meters of either sea surface height* |
| `swh_karin` | *The significant wave height in meters* |
| `swh_karin_qual` | *The bit mask naming what lowered the quality of `swh_karin`* |
| `swh_karin_quality` | *The quality band `swh_karin_qual` falls in* |
| `time` | *The instant the sample was measured at, in UTC* |

<!-- /tidemark-tables-samples -->

## The Pass Schedule

The package ships the pass schedule under `src/tidemark/swot/`, one Parquet file for each table, as [The Pass Schedule](../methods/schedule.md) sets out. `mise run docs:render` writes each table's section below from the schema the schedule checks that table against, and the sentence beneath its heading from the schema's docstring.

<!-- tidemark-tables-schedule -->

### `counts.parquet`

The counts table, one row for each gauge the station catalog holds, counting the passes of the 21-day orbit whose swath covers it.

| **Column** | **Holds** |
|---|---|
| `station` | *Which gauge a row is about, named as the station catalog files it* |
| `pass_numbers` | *Each pass number whose swath covers the gauge, in order* |
| `passes` | *The passes whose swath covered the gauge* |
| `passes_per_cycle` | *The passes whose swath covered the gauge in an average cycle, empty where no pass of the 21-day orbit covers any gauge* |
| `single_pass_number` | *Whether one pass number alone covers the gauge, which holds it at one distance across the swath in every cycle* |

### `cycles.parquet`

The cycles table, one row for each cycle of the 21-day orbit from the first the fetch kept a pass from to the last, naming the instant the cycle began.

| **Column** | **Holds** |
|---|---|
| `cycle_number` | *Which repeat of SWOT's ground track a row comes from* |
| `start` | *The instant the first pass of the cycle began, in UTC* |

### `distances.parquet`

The distances table, one row for each gauge and each pass of the 21-day orbit whose nadir track runs within 60 km of it, naming how far across the swath the gauge sits and which half swath holds it.

| **Column** | **Holds** |
|---|---|
| `station` | *Which gauge a row is about, named as the station catalog files it* |
| `cross_track_distance` | *The median distance in meters of the gauge from the pass's nadir track over the cycles the fetch kept, negative on its left side* |
| `half_swath` | *The half swath the gauge falls in, left or right of the track, empty where the gauge sits in the gap beneath the satellite* |
| `pass_number` | *Which pass a row comes from, a number it keeps every cycle* |

### `ground_tracks.parquet`

The ground tracks table, one row for each line of the nadir track of every pass whose track runs within 60 km of a gauge, in the order the satellite flew them, read from the cycle the fetch kept the most lines of that pass from.

| **Column** | **Holds** |
|---|---|
| `latitude` | *Where the point beneath the satellite sat in degrees north* |
| `longitude` | *Where the point beneath the satellite sat in degrees east, from -180 to 180* |
| `pass_number` | *Which pass a row comes from, a number it keeps every cycle* |
| `velocity_heading` | *The direction the satellite flew over the ground, in degrees clockwise from true north* |

### `looks.parquet`

The looks table, one row for each cycle of each pass whose swath covers a gauge, from the first crossing the fetch kept to the last, naming when the pass crossed the gauge or was due to and whether the fetched passes hold the look.

| **Column** | **Holds** |
|---|---|
| `station` | *Which gauge a row is about, named as the station catalog files it* |
| `cycle_number` | *Which repeat of SWOT's ground track a row comes from* |
| `pass_number` | *Which pass a row comes from, a number it keeps every cycle* |
| `seen` | *Whether the fetched passes hold the look, meaning a crossing of that cycle whose swath covers the gauge* |
| `time` | *The instant the pass crossed the gauge wherever the fetched passes hold that crossing, or the instant it was due to otherwise, in UTC* |

<!-- /tidemark-tables-schedule -->
