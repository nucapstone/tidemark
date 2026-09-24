# Gauges and Gaps

[Inside the Station Catalog](stations.md) names the service behind each column. This page covers the other half, meaning which gauges reach the table at all, what each one is there to do, how the catalog decides what measures the water at it, and the one column no service can fill.

## The Two Filters

`Catalog.shipped()` reads the table, and a property names each subset a later stage reads.

| **Property** | **Holds** |
|---|---|
| `low_cost` | *The low-cost gauges this project estimates without a survey* |
| `reference` | *The gauges an agency has already placed* |
| `unsurveyed` | *The gauges carrying no surveyed elevation yet* |

Two filters decide which gauges reach the table at all.

1. The catalog searches the ERDDAP for every dataset publishing `sea_surface_height_above_geopotential_datum`, the CF standard name every water level on that server carries, rather than for a pattern the dataset ids follow. A gauge from any maker or operator that publishes one is therefore found rather than filtered out before anything reads it.
2. Of those, the catalog keeps the gauges in Maine, reading the state out of the dataset's id and its title together, since the server publishes no field naming it:
   - Neither field carries the state for every gauge, in that the two Machias datasets name Maine only in the title while the Squamscott River dataset names New Hampshire only in the id.
   - A dataset naming no state, and one naming two different states, are both left out rather than resolved by guessing.

Each gauge the catalog keeps then reports the datum its own water level sits on, read from the attribute the ERDDAP publishes on that variable, so the table records a verified reference rather than an assumed one. Every Maine gauge on that server names the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml), and one naming another datum, or none at all, raises a notice. Every low-cost gauge but the one at Scarborough also publishes the results of the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality tests beside its water level, marking each reading good, unknown, suspect, failing, or missing, whereas the USGS gauges publish none. The loader that reads the records will carry those marks through.

## Anchors and Targets

The table holds two kinds of gauge, and the `anchor` column says which is which.

- A **target** is a low-cost gauge whose sensor elevation this project exists to estimate without a survey. Some targets already have a GNSS survey, which an estimate is judged against, and others have none yet, so the survey columns stay empty both for a target nobody has surveyed and for one whose survey the stakeholder has yet to share.
- An **anchor** is a gauge whose vertical reference an agency has already established, meaning the NOAA reference stations and the USGS gauges, which the comparison holds rather than estimates.

The split matters because the comparison reads a satellite pass across every gauge that pass crosses, and an anchor constrains what that pass contributes. The NOAA stations all sit on the open coast, whereas the USGS gauges sit up the Kennebec at Augusta, Gardiner, and Hallowell and on the Saco at Camp Ellis, so they anchor the estuaries that nothing else does.

The rule the catalog applies is that a gauge another agency operates arrives with a reference that agency established. That follows from the operator rather than from anything the services publish, so it is a judgment worth confirming with the stakeholder rather than a fact read off a server.

## The Machias Pair

Two datasets sit at Machias, `Hohonu_tide_Machias_radar` and `Hohonu_tide_Machias_ultrasonic`, at the same position and under the same place name, differing only in the sensor each one reads. Two sensors measuring one water surface is a cross-check the network supplies for free, since a disagreement between them comes from the sensors rather than from the water, which gives the comparison a way to see what a sensor contributes.

## The Reference Stations

The comparison needs gauges whose sensor elevations are already established, and the CO-OPS listing returns every Maine water level station NOAA still operates, meaning Eastport, Cutler Farris Wharf, Bar Harbor, Portland, and Seavey Island, and a `--check` run reports it the day NOAA adds or removes one. Wells is in the table as well, and the listing never returns it, because NOAA removed it on 2022-08-03. Its record still matters, since the low-cost network's own history reaches back past that date, so the catalog requests Wells by station id and records the removal date the API reports.

Which key a reference station takes follows from whether NOAA still operates it.

- A station NOAA operates takes `NWLON_<id>`, the id the NERACOOS ERDDAP uses for the dataset it serves that station under, so a reference row and a low-cost row read alike. The catalog builds that key rather than reading the dataset back, since the mirror publishes its height under a different variable name and names no datum at all.
- A station NOAA has removed takes its bare station id, because that server carries no dataset for a record it no longer receives.

## Reading the Sensor Type

The sensing technology matters later, because an ultrasonic sensor's reading depends on the air between the sensor and the water while a radar sensor's does not. The Hohonu dashboard is the only public source that names it, which we confirmed by reading every attribute the ERDDAP publishes for a gauge of each maker, so the catalog keeps each gauge's dashboard station beside the technology that page reported, taking the first sensor a page lists where it lists more than one.

Some gauges carry no sensor type at all.

- A Greenstream gauge appears under no Hohonu station, so the rebuild reports a notice and the column stays empty.
- The GMRI Pier gauge in Portland has a dashboard station whose page lists no sensor, which also raises a notice.
- An anchor has no dashboard station either, so the USGS gauges report the same notice the Greenstream gauges do. The NOAA stations reach the table from CO-OPS rather than from the ERDDAP, so the rebuild never looks up a dashboard station for them. Neither empty column is a gap worth closing, because the sensing technology is a question about the network being placed rather than about the gauges placing it.

## Waiting on the Survey

The one thing no service publishes is the elevation of the sensor itself, which is the number this project exists to estimate without a survey. The stakeholder has it from Global Navigation Satellite System surveys that tie each surveyed sensor to NAVD 88, following the protocol [SECOORA](https://secoora.org/) sets for the network, which is designed to hold the total vertical uncertainty under **five centimeters**. That figure is the protocol's design target rather than a measured result, as [The Unsurveyed Gauge](../background/network.md#distance-and-survey) records.

The survey columns sit empty today rather than absent, so a later stage can distinguish a gauge nobody has surveyed from one whose survey has not yet reached the repository. A rebuild reports a notice when one of them goes missing from the table altogether, since writing the stakeholder's records back as empty would be worse than stopping with an error.

## Open Questions

Several questions are open rather than answered, and each is recorded here so a later stage does not mistake silence for a decision.

### The Boothbay Harbor Position

The catalog takes every gauge's position from the ERDDAP, and the Hohonu dashboard places the Boothbay Harbor gauge **244 meters** north and 72 meters west of where the ERDDAP does. The rebuild reports it as a notice, and the stakeholder is better placed to resolve it than either service is.

### The Period of Record

The table carries none, whereas the dataset listing reports the first and last reading each gauge holds. The period of record decides which gauges the comparison can use, since a gauge needs readings from the years the Surface Water and Ocean Topography (SWOT) satellite has been in orbit.

### The Greenstream Sensor Type

No public source names whether a Greenstream gauge measures by ultrasound or by radar, so those rows stay empty. The stakeholder can supply it, and until then the comparison cannot correct a Greenstream reading for the air temperature an ultrasonic sensor depends on.

### The Unnamed State

The state rule reads the dataset's id and its title, so a Maine gauge whose id and title name no state would be left out without a notice. Every dataset naming no state today either sits in Rhode Island or mirrors a NOAA station, so nothing is missing, and the guard that would close this needs a way to tell a gauge worth noticing from the many mirrors that are not.
