# Data Sources

A page in this section says where each kind of data the comparison reads comes from, and what ***Tidemark*** keeps of it and how it fetches it. The table below names each kind the project keeps, the side of the comparison it serves, how a clone comes to hold it and where, and the section of [The Data Tables](../reference/tables.md) that lists its columns, written from the declaration in `tidemark.docs.holdings` by `mise run docs:render`.

<!-- tidemark-holdings -->

| **Data** | **Side** | **How a Clone Holds It** | **Columns** |
|---|---|---|---|
| [The station catalog](stations.md) | Gauge | *Ships with the clone in `src/tidemark/gauges/`, rebuilt by `mise run data:catalog`, and `mise run data:catalog -- --check` compares it with the NERACOOS ERDDAP, NOAA CO-OPS, and the Hohonu dashboard* | [The Station Catalog](../reference/tables.md#the-station-catalog) |
| [Each gauge's series](series.md) | Gauge | *Fetched from the NERACOOS ERDDAP and NOAA CO-OPS into `data/gauges/` by `mise run data:fetch:gauges`* | [The Gauge Series](../reference/tables.md#the-gauge-series) |
| [The SWOT samples](swot.md) | Satellite | *Fetched from PO.DAAC into `data/swot/` by `mise run data:fetch:swot`, with a free NASA Earthdata login, which `mise run data:login:earthdata` saves* | [The Samples](../reference/tables.md#the-samples) |
| [The pass schedule](../methods/schedule.md) | Satellite | *Ships with the clone in `src/tidemark/swot/`, rebuilt by `mise run data:schedule`, and `mise run data:schedule -- --check` compares it with the SWOT samples the clone has fetched* | [The Pass Schedule](../reference/tables.md#the-pass-schedule) |

<!-- /tidemark-holdings -->

## The Pages

[Inside the Station Catalog](stations.md) follows the station table the package ships back to the services behind each of its columns, and sets out how a rebuild writes it.

[Gauges and Gaps](coverage.md) sets out which gauges reach the table, what each one is there to do, how the catalog reads what measures the water at it, and the one column no service can fill.

[The Gauge Series](series.md) follows each gauge's water level from the ERDDAP, or a NOAA station's from NOAA's CO-OPS Data API, into one table, covering what a reading holds, how the series are fetched, and where a series the stakeholder provides goes. A NOAA station's series is held on its station datum and read on NAVD 88, or on mean lower low water at Bar Harbor.

[The Satellite Passes](swot.md) follows each SWOT pass near a gauge from PO.DAAC into one table of samples, covering which passes are kept, what each one keeps, how they are fetched, and how a sample differs from the Level 3 height AVISO builds from the same pass.

[Tables by Name](../reference/index.md) says what a column, a field, an option, a task, or a color is, looked up by its name in a table written from its declaration.
