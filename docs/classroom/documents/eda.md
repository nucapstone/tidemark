# Exploratory Data Analysis

This is our first look at the data behind the goal in [`proposal.md`](proposal.md) and the risks in [`plan.md`](plan.md). Each section links the site page that covers its finding in full.

## Coverage

![Every gauge the catalog carries on the Maine coast, beneath the half swaths of each pass that covers one](../../pages/figures/network_map.svg)

<!-- tidemark-caption-network_map -->

Data from

- [^statcan2021] Statistics Canada
- [^census2024] U.S. Census Bureau
- [^gmri2026] GMRI, NERACOOS
- [^usgs1994] USGS
- [^coops2026] NOAA CO-OPS
- [^swot2025] SWOT, PO.DAAC

<!-- /tidemark-caption-network_map -->

The map shows every gauge in the station catalog under the strips of water that each SWOT pass measures, the two halves of its swath. It is the view the ring map under **[The Coverage Map](https://tidemark.fyi/methods/schedule#the-coverage-map)** opens on, where pointing at a gauge gives its passes per cycle. SWOT's 21-day orbit repeats the same tracks every cycle, so the pass numbers that cover a gauge set how often we can compare at it. We found every gauge outside the Kennebec covered 0.9 to 3.8 times per cycle. The passes fetched so far already cross each covered gauge 51 to 216 times, before quality flags and gaps in a gauge's own record thin them out.

| **Pass Numbers** | **Passes per Cycle** | **Passes So Far** | **Gauges** |
|---|---|---|---|
| Four | 3.79 | 216 | Port Clyde and the Apprenticeshop, Lindsey Brook, and the Public Landing in Rockland |
| Three | 2.79 to 2.86 | 159 to 163 | Bar Harbor, Jordan's Pier in Milbridge, Portland, GMRI Pier, Fore River, Scarborough River, and Wells |
| Two | 1.84 to 1.93 | 105 to 110 | Eastport, Jonesport, the Damariscotta River, Chebeague Island, Camp Ellis, Kennebunkport, Cape Neddick, and Seavey Island |
| One | 0.89 to 0.95 | 51 to 54 | Cutler Farris Wharf, both Machias sensors, Verona Bridge, Stonington Harbor, and Boothbay Harbor |
| None | 0 | 0 | The seven on the Kennebec, from Fort Popham at its mouth to Augusta |

- The seven Kennebec gauges sit in the gap beneath the satellite on both passes that cross the river, as **[Across the Network](https://tidemark.fyi/methods/schedule#across-the-network)** shows.
- Gauges covered by only one pass number rely most on the anchors, as **[One Pass Number Alone](https://tidemark.fyi/methods/schedule#one-pass-number-alone)** explains.
- Of the 3,309 times a pass was due over a gauge, the passes we fetched hold 3,173, as listed in **[Looks Held and Missing](https://tidemark.fyi/methods/schedule#looks-held-and-missing)**.

## The Gauge Records

| **Finding** | **Source** |
|---|---|
| *Every gauge publishes a water surface elevation above NAVD 88, not its distance down to the water* | **[Readings and Flags](https://tidemark.fyi/data/series#readings-and-flags)** |
| *Every low-cost gauge but Scarborough publishes QARTOD quality flags, and the USGS gauges publish none* | **[Readings and Flags](https://tidemark.fyi/data/series#readings-and-flags)** |
| *The USGS gauges read every six minutes, the Greenstream gauges every six or fifteen, and a Hohonu gauge anywhere from every half minute to every twelve minutes, and the interval can change partway through a series* | **[Readings and Flags](https://tidemark.fyi/data/series#readings-and-flags)** |
| *Each Hohonu gauge's flood thresholds are given both above NAVD 88 and as a distance to the water, and each pair adds up to within 0.01 ft of the sensor elevation the network uses wherever the dashboard's installation history gives that elevation, except at Machias, where the pair at each sensor adds up to 0.16 ft (4.9 cm) more* | **[The Surveyed Elevation](https://tidemark.fyi/data/stations#the-surveyed-elevation)** |
| *The Fore River sensor has no water beneath it at a spring low tide* | [Its dashboard page](https://dashboard.hohonu.io/station/hohonu-191) |

## The Machias Sensors

Both sensors at Machias, which **[The Machias Pair](https://tidemark.fyi/data/stations#the-machias-pair)** describes, were raised about a meter between 2024-09-27 and 2024-10-02, and a new sensor took over the radar's record from 2025-10-20. The installation history behind the dashboard pages of the [radar](https://dashboard.hohonu.io/station/hohonu-149) and the [ultrasonic](https://dashboard.hohonu.io/station/hohonu-148) gives the sensor elevation the network used in each period, above NAVD 88.

| **Sensor** | **Until 2024-09-27** | **From 2024-10-02** | **From 2025-10-20** |
|---|---|---|---|
| Radar | 4.212 m | 5.261 m | 5.087 m, under a new sensor |
| Ultrasonic | 4.121 m | 5.160 m | *Unchanged* |

We found that the water surface elevations the [NERACOOS ERDDAP](https://data.neracoos.org/erddap/) publishes for both sensors move no more than a few centimeters against NOAA's gauge at [Cutler](https://tidesandcurrents.noaa.gov/stationhome.html?id=8411060) at either change, where an elevation left unchanged would have shown a step of about a meter.

## The Anchors

The NOAA stations and the USGS gauges come with a vertical reference an agency has already established, as **[Anchors and Targets](https://tidemark.fyi/methods/graph#anchors-and-targets)** describes. The passes reach them unevenly.

| **Anchor** | **Pass Numbers** | **Note** |
|---|---|---|
| Eastport | 214, 520 | |
| Cutler Farris Wharf | 520 | One pass number only |
| Bar Harbor | 7, 242, 520 | No NAVD 88 tie |
| Portland | 270, 313, 548 | |
| Seavey Island | 35, 313 | |
| Wells | 35, 270, 313 | Removed by NOAA on 2022-08-03, before SWOT's 21-day orbit began |
| Camp Ellis, on the Saco | 270, 313 | The only USGS gauge a pass covers |
| Augusta, Gardiner, and Hallowell, on the Kennebec | None | In the gap beneath the satellite |

That leaves Eastport, Cutler, Portland, Seavey Island, and Camp Ellis to set the overall level. Within the default 5 km search radius, we found that almost none of the product's standard heights are flagged good at any of them, which matters for the product choice in [#69](https://github.com/nucapstone/tidemark/issues/69) and for the radius the pass reduction settles on.

## Data and Code

- **Gauges**: The station catalog, `src/tidemark/gauges/stations.parquet`, comes from the [NERACOOS ERDDAP](https://data.neracoos.org/erddap/), the [NOAA CO-OPS metadata API](https://api.tidesandcurrents.noaa.gov/mdapi/prod/), and the [Hohonu dashboard](https://dashboard.hohonu.io/), as **[Inside the Station Catalog](https://tidemark.fyi/data/stations)** explains.
- **Passes**: The passes come from the [SWOT Level 2 KaRIn Low Rate Sea Surface Height](https://podaac.jpl.nasa.gov/dataset/SWOT_L2_LR_SSH_D) collection at [PO.DAAC](https://podaac.jpl.nasa.gov/), fetched into `data/swot/`, which git ignores, so nothing fetched enters the repository.
- **Schedule**: The pass schedule the package ships under `src/tidemark/swot/` holds each gauge's distance from every pass, and which passes we have and which are missing, as **[The Pass Schedule](https://tidemark.fyi/methods/schedule)** explains.
- **Figure**: `docs/.vitepress/lib/shared/schedule/network.ts` draws the map from the catalog and the schedule.

## Recreating the Figure

Starting from a clone set up with the [README](../../../.github/README.md)'s Quickstart, with every check in **[From a Fresh Clone](https://tidemark.fyi/reproduce/clone)** passing, redraw the map from the tables the package ships, which `mise render` writes out for the site:

```bash
mise render
mise draw
```

That writes `docs/pages/figures/network_map.svg` beside the site's other drawings and needs no login. To rebuild those tables from their sources first:

1. Rebuild the station catalog with `mise run data:catalog`.
2. Save a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) login with `mise run data:login:earthdata`.
3. Fetch the passes near each gauge with `mise run data:fetch:swot`.
4. Rebuild the schedule with `mise run data:schedule`, then run `mise render` and `mise draw` again.

[^statcan2021]: Statistics Canada 2021. "Provinces/Territories, Cartographic Boundary File, 2021 Census." <https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/files-fichiers/lpr_000b21a_e.zip>. Adapted from Statistics Canada, Provinces/Territories, Cartographic Boundary File, 2021 Census, January 1, 2021. This does not constitute an endorsement by Statistics Canada of this product.

[^census2024]: U.S. Census Bureau 2024. "2024 Cartographic Boundary File (SHP), State and Equivalent Entities for United States, 1:500,000." <https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip>.

[^gmri2026]: Gulf of Maine Research Institute & Brown University 2026. "NERACOOS ERDDAP." *Northeastern Regional Association of Coastal Ocean Observing Systems*. <https://data.neracoos.org/erddap/>. These research findings were informed in part by data provided by the Northeastern Regional Association of Coastal Ocean Observing Systems (NERACOOS) and accessed through NERACOOS's ERDDAP. NERACOOS is a component of the U.S. Integrated Ocean Observing System.

[^usgs1994]: United States Geological Survey 1994. "USGS Water Data for the Nation." <https://doi.org/10.5066/F7P55KJN>. Credit: U.S. Geological Survey

[^coops2026]: NOAA CO-OPS 2026. "CO-OPS Data Retrieval API." <https://api.tidesandcurrents.noaa.gov/api/prod/>.

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.
