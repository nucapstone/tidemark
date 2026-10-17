# Gauges and Gaps

[Inside the Station Catalog](stations.md) names the service behind each column, whereas this page sets out which gauges reach the table, what each one is there to do, how the catalog reads what measures the water at it, and the one column no service can fill.

## The Two Filters

Two filters decide which gauges the catalog reads at all.

1. The catalog searches the ERDDAP for every dataset publishing `sea_surface_height_above_geopotential_datum`, the CF standard name every water level on that server carries, so a gauge from any maker or operator is found, whatever pattern its dataset id follows.
2. Of those, the catalog keeps the gauges in Maine, reading the state out of the dataset's id and its title together, since the server publishes no field naming it:
   - Neither field carries the state for every gauge, in that the two Machias datasets name Maine only in the title, while the Squamscott River dataset names New Hampshire only in the id.
   - A dataset naming no state, and one naming two different states, are both left out.

The catalog then writes a gauge it reads only where it declares the vendor that gauge's dataset id opens on, as [The Services](stations.md#the-services) sets out, and leaves any other out of the table.

Each gauge the catalog writes from the ERDDAP reports the datum its own water level sits on, read from the attribute the ERDDAP publishes on that variable, so the table records a verified reference rather than an assumed one. Every Maine gauge on that server names the [North American Vertical Datum of 1988](https://geodesy.noaa.gov/datums/vertical/north-american-vertical-datum-1988.shtml), and one naming another datum, or none at all, raises a notice. The low-cost gauges also publish the [QARTOD](https://ioos.noaa.gov/project/qartod/) quality flags beside each reading, which [The Gauge Series](series.md#a-reading-and-its-flags) sets out with the gauges that publish none.

## Anchors and Targets

The table holds two kinds of gauge, and the `anchor` column says which is which.

- A **target** is a low-cost gauge whose sensor elevation this project estimates without a survey, meaning the gauges the Gulf of Maine Research Institute and Brown University run, and a target that has a Global Navigation Satellite System (*GNSS*) survey is judged against it.
- An **anchor** is a gauge another agency operates, meaning the NOAA stations and the USGS gauges, and so arrives with the vertical reference that agency established, which the comparison holds rather than estimates. No service publishes which gauges are anchors, so the catalog reads every NOAA station as one, and a gauge on the ERDDAP as one wherever its vendor is declared as an agency, as the table under [The Services](stations.md#the-services) sets out.

`Catalog.shipped()` reads the table, and its `low_cost`, `anchors`, and `unsurveyed` properties hold the targets, the anchors, and the gauges carrying no surveyed elevation.

The split matters because the comparison reads a satellite pass across every gauge that pass crosses, and an anchor constrains what that pass contributes. The NOAA stations all sit on the open coast, whereas the USGS gauges sit up the Kennebec at Augusta, Gardiner, and Hallowell, and on the Saco at Camp Ellis. The three on the Kennebec sit in the gap beneath the satellite on both passes that cross the river, as [Across the Network](../methods/schedule.md#across-the-network) sets out, leaving Camp Ellis the one USGS gauge a pass covers.

## The Machias Pair

Two datasets sit at Machias, `Hohonu_tide_Machias_radar` and `Hohonu_tide_Machias_ultrasonic`, at the same position and under the same place name, differing only in the sensor each one reads, so a disagreement between them comes from the sensors rather than from the water.

## The NOAA Stations

The CO-OPS listing returns every Maine water level station NOAA still operates, meaning Eastport, Cutler Farris Wharf, Bar Harbor, Portland, and Seavey Island, and `mise run data:catalog -- --check` reports the day NOAA adds or removes one. The listing never returns Wells, which NOAA removed on 2022-08-03, yet the low-cost network's own history reaches back past that date, so the catalog requests Wells by station id and records the removal date the API reports.

Which key a NOAA station takes follows from whether NOAA still operates it.

- A station NOAA operates takes `NWLON_<id>`, the id the NERACOOS ERDDAP uses for the dataset it serves that station under, so a NOAA row and a low-cost row read alike. The catalog builds that key rather than reading the dataset back, since the mirror publishes its height under a different variable name and names no datum at all.
- A station NOAA has removed takes its bare station id, because that server carries no dataset for a station it no longer receives.

Each station's series comes from the CO-OPS Data API rather than from that mirror, held on the station datum, and is read on the datum the station's table on the metadata API supports. Every table but Bar Harbor's lists NAVD 88, Wells's among them, putting those stations' heights above NAVD 88, whereas Bar Harbor's lists no NAVD 88 tie, so its heights are read above mean lower low water and never enter an NAVD 88 column. Beside each height the series carries `stnd_meters`, `sigma_meters`, the four `coops_` flags, and `verified`, as [A NOAA Station's Reading](series.md#a-noaa-station-s-reading) sets out.

## Reading the Sensor Type

The sensing technology matters because an ultrasonic sensor's reading depends on the air between the sensor and the water, whereas a radar sensor's does not. The catalog keeps each gauge's station on the [Hohonu dashboard](stations.md#the-services) beside the technology that page reports, taking the first sensor where a page lists more than one. The dashboard also places the Boothbay Harbor gauge **244 meters** north and 72 meters west of where the ERDDAP does, which a rebuild reports as a notice.

Some gauges carry no sensor type at all.

- A Greenstream gauge or a Brown University gauge appears under no Hohonu station, so the rebuild reports a notice, and the column stays empty.
- The GMRI Pier gauge in Portland has a dashboard station whose page lists no sensor, which also raises a notice.
- An anchor has no dashboard station, so the USGS gauges raise the same notice the Greenstream gauges do, whereas the NOAA stations reach the table from CO-OPS and are never looked up on the dashboard.

## The Surveyed Elevation

No service publishes the surveyed elevation of a sensor, the number each target is estimated for. The [Hohonu dashboard](stations.md#the-services) does give each Hohonu gauge's flood thresholds both above NAVD 88 and as a distance to the water. Wherever the installation history behind the dashboard gives the sensor elevation the network subtracts each distance from, each pair adds up to that elevation within 0.01 ft, so a pair's sum less the published water surface elevation gives the distance *d*. Machias is the exception, since the pair at each of its sensors adds up to 0.16 ft (4.9 cm) more. The stakeholder has the surveyed elevations from the GNSS surveys [The Unsurveyed Gauge](../background/network.md#distance-and-survey) describes, which tie each surveyed sensor to NAVD 88 under the protocol [SECOORA](https://secoora.org/) sets for the network, whose goal of holding the total vertical uncertainty under **five centimeters** is a design goal rather than a measured result.

The survey columns sit empty rather than absent for every gauge whose survey the table does not carry, and a rebuild reports a notice when one of them goes missing from the table altogether.
