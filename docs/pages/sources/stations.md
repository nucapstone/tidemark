# Where the Data Comes From

Comparing a satellite pass against a tide gauge starts with knowing where the gauge sits and what measures the water there, and until now ***Tidemark*** held neither. The package ships one table, `src/tidemark/gauges/stations.csv`, carrying every gauge the comparison reads. This page names the service behind each column, the rules that keep a gauge in the table, and what the table still leaves empty.

## The Services

The gauges this project serves are the network the [Gulf of Maine Research Institute](https://gmri.org/) and [NERACOOS](https://neracoos.org/) operate along the Maine coast, built from gauges by two makers, Hohonu and Greenstream. NERACOOS publishes one dataset per gauge on its [ERDDAP server](https://data.neracoos.org/erddap/), and that server carries gauges from other operators beside them, including four the USGS runs on the Kennebec and the Saco.

The reference gauges come from NOAA's Center for Operational Oceanographic Products and Services (CO-OPS), whose [metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/) lists every water level station it operates and, for a station it has removed, the first and last dates of the record.

Neither service publishes whether a gauge measures the water by ultrasound or by radar, so the catalog reads that from the [Hohonu dashboard](https://dashboard.hohonu.io/), which renders a page per station naming the sensors installed there.

Every request goes through one session, which names this project in its `User-Agent` and retries a request the service never answered and one it answered with a server error, waiting longer between attempts each time. A refusal the service meant is never retried, since no number of attempts changes it.

## What Each Column Holds

<!-- tidemark-stations -->

| **Column** | **Holds** | **Filled From** |
|---|---|---|
| `station` | *The key every later stage reads a gauge by* | The ERDDAP and CO-OPS |
| `anchor` | *Whether an agency has already established this gauge's vertical reference* | The operator |
| `coops_id` | *The NOAA station id, which stays empty on a gauge NOAA does not operate* | CO-OPS |
| `datum` | *The vertical datum this gauge's water levels are measured from, meaning the surface that counts as zero height* | The ERDDAP |
| `hohonu` | *The Hohonu dashboard station the sensor type is read from, which stays empty where a gauge has none* | The previous table |
| `latitude` | *Where the gauge sits in degrees north, inside Maine's extent* | The ERDDAP and CO-OPS |
| `longitude` | *Where the gauge sits in degrees east and negative west of Greenwich, inside Maine's extent* | The ERDDAP and CO-OPS |
| `name` | *The place the gauge sits* | The ERDDAP and CO-OPS |
| `operator` | *Who runs the gauge* | The ERDDAP and CO-OPS |
| `retired` | *The date NOAA removed the station, which stays empty while it operates* | CO-OPS |
| `sensor` | *How the gauge measures the distance to the water, by ultrasound or by radar, which stays empty where the Hohonu dashboard names no sensor* | The Hohonu dashboard |
| `sensor_navd88_m` | *The surveyed elevation of the sensor in meters above NAVD 88, which stays empty until a survey establishes it* | The previous table |
| `source` | *Which service supplied the row, either the NERACOOS ERDDAP or NOAA CO-OPS* | The ERDDAP and CO-OPS |
| `survey_date` | *The date the survey ran, which stays empty until one has run* | The previous table |
| `survey_frame` | *The reference frame the survey worked in, which stays empty until a survey has run* | The previous table |
| `survey_geoid` | *The geoid model the survey read its height above sea level from, which stays empty until a survey has run* | The previous table |
| `survey_method` | *How the survey established the elevation, which stays empty until one has run* | The previous table |
| `survey_uncertainty_m` | *The vertical uncertainty the survey reports in meters, which stays empty until a survey has run* | The previous table |
| `vendor` | *The maker of a low-cost gauge or the operator of a gauge from another network, read from the dataset id's prefix* | The ERDDAP |

<!-- /tidemark-stations -->

Several columns carry a value whichever service a row came from, since every gauge needs a key, a place name, a position, and an operator. The columns no service publishes read out of the table a rebuild is about to replace, which is how a gauge's Hohonu station and the stakeholder's survey records survive one.

The table pairs no gauge with a reference station. Which reference station a gauge is compared against depends on which satellite passes reach both of them, so that pairing belongs to a later stage rather than to this table.

## Which Gauges the Table Covers

`Catalog.shipped()` reads the table, and a property names each subset a later stage reads, meaning `low_cost` for the gauges whose elevation a survey establishes, `reference` for the gauges an agency has already placed, and `unsurveyed` for the gauges carrying no surveyed elevation yet.

Two filters decide which gauges reach the table at all.

1. The catalog searches the ERDDAP for every dataset publishing `sea_surface_height_above_geopotential_datum`, the CF standard name every water level on that server carries, rather than for a pattern the dataset ids follow. A gauge from any maker or operator that publishes one is therefore found rather than filtered out before anything reads it.
2. Of those, the catalog keeps the gauges in Maine, reading the state out of the dataset's id and its title together, since the server publishes no field naming it:
   - Neither field carries the state for every gauge, in that the two Machias datasets name Maine only in the title while the Squamscott River dataset names New Hampshire only in the id.
   - A dataset naming no state, and one naming two different states, are both left out rather than resolved by guessing.

Each gauge the catalog keeps then reports the datum its own water level sits on, read from the attribute the ERDDAP publishes on that variable, so the table records a verified reference rather than an assumed one. Every Maine gauge on that server names the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml), and one naming another datum, or none at all, raises a notice. Each also publishes the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality tests beside its water level, which the loader that reads the records will carry through.

## Anchors and Targets

The table holds two kinds of gauge, and the `anchor` column says which is which.

- A **target** is a gauge whose sensor elevation rests on a GNSS survey, which is the low-cost network and the thing this project exists to place without one.
- An **anchor** is a gauge whose vertical reference an agency has already established, meaning the NOAA reference stations and the USGS gauges, which the comparison holds rather than estimates.

The split matters because the comparison reads a satellite pass across every gauge that pass crosses, and an anchor constrains what that pass contributes. The NOAA stations all sit on the open coast, whereas the USGS gauges sit up the Kennebec at Augusta, Gardiner, and Hallowell and on the Saco at Camp Ellis, so they anchor the estuaries that nothing else does.

The rule the catalog applies is that a gauge another agency operates arrives with a reference that agency established. That follows from the operator rather than from anything the services publish, so it is a judgment worth confirming with the stakeholder rather than a fact read off a server.

## The Machias Pair

Two datasets sit at Machias, `Hohonu_tide_Machias_radar` and `Hohonu_tide_Machias_ultrasonic`, at the same position and under the same place name, differing only in the sensor each one reads. Two sensors measuring one water surface is a cross-check the network supplies for free, since a disagreement between them comes from the sensors rather than from the water, which gives the comparison a way to see what a sensor contributes.

## Reading the Sensor Type

The sensing technology matters later, because an ultrasonic sensor's reading depends on the air between the sensor and the water while a radar sensor's does not. The Hohonu dashboard is the only public source that names it, which we confirmed by reading every attribute the ERDDAP publishes for a gauge of each maker, so the catalog keeps each gauge's dashboard station beside the technology that page reported, taking the first sensor a page lists where it lists more than one.

Three groups of gauge carry no sensor type.

- A Greenstream gauge appears under no Hohonu station, so the rebuild reports a notice and the column stays empty.
- The GMRI Pier gauge in Portland has a dashboard station whose page lists no sensor, which also raises a notice.
- An anchor has no dashboard station either, so the USGS gauges report the same notice the Greenstream gauges do. The NOAA stations reach the table from CO-OPS rather than from the ERDDAP, so the rebuild never looks up a dashboard station for them. Neither empty column is a gap worth closing, because the sensing technology is a question about the network being placed rather than about the gauges placing it.

## The Reference Stations

The comparison needs gauges whose sensor elevations are already established, and the CO-OPS listing returns every Maine water level station NOAA still operates, meaning Eastport, Cutler Farris Wharf, Bar Harbor, Portland, and Seavey Island, and a `--check` run reports it the day NOAA adds or removes one. Wells is in the table as well, and the listing never returns it, because NOAA removed it on 2022-08-03. Its record still matters, since the low-cost network's own history reaches back past that date, so the catalog requests Wells by station id and records the removal date the API reports.

Which key a reference station takes follows from whether NOAA still operates it.

- A station NOAA operates takes `NWLON_<id>`, the id the NERACOOS ERDDAP uses for the dataset it serves that station under, so a reference row and a low-cost row read alike. The catalog builds that key rather than reading the dataset back, since the mirror publishes its height under a different variable name and names no datum at all.
- A station NOAA has removed takes its bare station id, because that server carries no dataset for a record it no longer receives.

## Waiting on the Survey

The one thing no service publishes is the elevation of the sensor itself, which is the number this project exists to estimate without a survey. The stakeholder has it from Global Navigation Satellite System surveys that tie each sensor to NAVD 88, following the protocol [SECOORA](https://secoora.org/) sets for the network, and reports a target vertical uncertainty under **five centimeters**.

The survey columns sit empty today rather than absent, so a later stage can distinguish a gauge nobody has surveyed from one whose survey has not yet reached the repository. A rebuild reports a notice when one of them goes missing from the table altogether, since writing the stakeholder's records back as empty would be worse than stopping with an error.

## Rebuilding the Table

The catalog is the one input the package ships rather than fetches, since the table is small enough to review as a diff. Rebuild it from the services:

```bash
mise run data:catalog
```

Read the same services without writing anything, which is what to run before a release:

```bash
mise run data:catalog -- --check
```

The check prints every station the live answer adds, drops, or changes, and exits 1 when anything differs, so it fails a release that would otherwise ship a stale table. A rebuild reads the search once and the dataset listing once, then one page per gauge for the datum, one per mapped gauge for the sensor, and one per reference station, which comes to around fifty requests over the shared session.

Both modes print a notice for anything the services left unread, and a notice is information rather than a failure, so a rebuild writes the table whatever it found.

- A gauge maps to no Hohonu station, so its sensor type stays unread.
- A gauge's dashboard station lists no sensor at all.
- A gauge names a datum other than NAVD 88 for its own water level, or names none at all.
- The two services place a gauge more than a thousandth of a degree apart, which is about **111 meters** north to south and about 80 meters east to west at these latitudes.
- A column no service publishes has gone missing from the table, so every gauge would read it as empty.

## What Stays Open

Several questions are open rather than answered, and each is recorded here so a later stage does not mistake silence for a decision.

### The Boothbay Harbor Position

The catalog takes every gauge's position from the ERDDAP, and the Hohonu dashboard places the Boothbay Harbor gauge **244 meters** north and 72 meters west of where the ERDDAP does. The rebuild reports it as a notice, and the stakeholder is better placed to resolve it than either service is.

### The Period of Record

The table carries none, whereas the dataset listing reports the first and last reading each gauge holds. The period of record decides which gauges the comparison can use, since a gauge needs readings from the years the Surface Water and Ocean Topography (SWOT) satellite has been in orbit.

### The Greenstream Sensor Type

No public source names whether a Greenstream gauge measures by ultrasound or by radar, so those rows stay empty. The stakeholder can supply it, and until then the comparison cannot correct a Greenstream reading for the air temperature an ultrasonic sensor depends on.

### A Gauge Naming No State

The state rule reads the dataset's id and its title, so a Maine gauge whose id and title name no state would be left out without a notice. Every dataset naming no state today either sits in Rhode Island or mirrors a NOAA station, so nothing is missing, and the guard that would close this needs a way to tell a gauge worth noticing from the many mirrors that are not.
