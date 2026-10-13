# Sources

Every comparison ***Tidemark*** makes rests on data another organization publishes, so a page in this section follows one input back to the service that provides it and names what the project reads from that service, whereas the [front page](../index.md) lists the sources side by side.

[Inside the Station Catalog](stations.md) follows the station table the package ships back to the services behind each of its columns, and sets out what every column holds and how a rebuild writes it.

[Gauges and Gaps](coverage.md) sets out which gauges reach the table, what each one is there to do, how the catalog reads what measures the water at it, and the one column no service can fill.

[The Gauge Series](series.md) follows each gauge's water level from the ERDDAP, or a NOAA station's from NOAA's CO-OPS Data API, into one table, covering what a reading holds, how the series are fetched, and where a series the stakeholder provides goes. A NOAA station's series is held on its station datum, seeded from the snapshot on the project's `data` release while it holds no month, and read on NAVD 88, or on mean lower low water at Bar Harbor, beside the standard deviation of its samples, NOAA's four quality flags, and whether NOAA has verified each reading.

[The Satellite Passes](swot.md) follows each SWOT pass near a gauge from PO.DAAC into one table of samples, covering which passes are kept, what each one keeps, how they are fetched, and how a sample differs from the Level 3 height AVISO builds from the same pass.

The [Reference](../reference/index.md) section lists each service's response as a lookup table, one row per field, for a reader who already knows which service they are asking about.
