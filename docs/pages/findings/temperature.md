# The Air Temperature Error

Maine's low-cost gauges are ultrasonic and radar sensors that report the distance down to the water[^baranes2026]. An ultrasonic gauge times a pulse of sound down to the water and back, and the speed of sound rises with the air temperature, so a gauge that misjudges the air beneath it misreads the distance[^panagopoulos2021][^theodoro2023], as [The Gauge's Reading](../studies/gauge.md#its-measured-size) sets out from the field tests. This page measures how much of that error Maine's low-cost gauges carry, first at Machias, where an ultrasonic gauge stands beside a radar gauge that reads the distance without sound, and then at each low-cost gauge against the nearest NOAA station recording the air temperature. [`mise run data:compare`](../reproduce/tasks.md#data) computes every table here again from the series a fresh clone fetches, and [`mise run docs:render`](../reproduce/tasks.md#docs) writes each number.

## The Fit

We difference the two series at each six-minute instant both keep beside an air temperature no NOAA check flagged, leaving out each day a sensor change spans and each difference further from the median than the screen allows, and fit that difference by least squares against the air temperature, the hour of day, the season as an annual harmonic, a trend, and a step at each sensor change, with a 95% interval on each term from resampling whole days. Against a NOAA station, each series first has its own fitted tide taken out, and both tides leave out the solar daily, annual, and semiannual constituents, so a temperature error on those cycles stays in the difference for the fit to measure.

The **daily size** is the root-mean-square of the part of the difference the fit gives the hour and the air temperature within each day, and the **seasonal size** is the span of the monthly means of the part it gives the season and the air temperature. We read both at the six-minute reading nearest each pass of SWOT over the gauge. The **share** is the slope of the difference on the full correction a sensor would need if it recomputed the speed of sound from the air temperature alone, added beside every other term of the fit, which reads how much of that uncorrected error the gauge's published readings keep from how the difference grows with the distance down to the water.

## At Machias

<!-- tidemark-temperature-direct -->

The difference between the ultrasonic gauge at Machias and the radar beside it changes by −0.43 mm, with a 95% interval from −0.52 to −0.33 mm, for each degree Celsius. At the passes, the part of the difference the fit gives the hour and the air temperature within each day has a root-mean-square of 0.8 cm, and the monthly means of the part it gives the season and the air temperature span 1.2 cm. Beside the whole fit, the difference carries a share of −0.04, with a 95% interval from −0.06 to −0.02, of the correction recomputing the speed of sound from the air temperature, where 0 means the published readings already remove the whole effect, 1 means they remove none, and a share below 0 means they remove more than the whole effect.

<!-- /tidemark-temperature-direct -->

The ultrasonic gauge's published readings at Machias therefore remove slightly more than the whole effect, leaving an error at the passes on the order of a centimeter.

## Across the Network

No radar stands beside any other low-cost gauge, so each gauge is set against the NOAA station nearest it that records the air temperature, once both tides are out. An anchor and a gauge the lab drops are left out, as is any pair whose paired readings span less than a year, the period of the seasonal term. The radar at Machias tests that route, since its reading does not depend on the air. The station catalog names the sensor type at Machias alone, so at every other gauge the share reads how much of an uncorrected speed of sound's error the published readings keep, whatever the sensor.

<!-- tidemark-temperature-control -->

The difference between the radar at Machias, which reads the distance to the water without sound, and Cutler Farris Wharf, 20.2 km away, changes by 1.28 mm, with a 95% interval from 0.73 to 1.79 mm, for each degree Celsius. The monthly means of the part of that difference the fit gives the season and the air temperature span 6.0 cm at the passes, against 1.2 cm for the ultrasonic gauge against the radar. The radar's share against the station is −0.01, with a 95% interval from −0.08 to 0.05, and the share's interval lies wholly above 0 at Fore River, Portland and Jordan's Pier, Milbridge among the gauges against a NOAA station.

<!-- /tidemark-temperature-control -->

The radar picks up an air term and a seasonal size larger than the ultrasonic gauge's against the radar, so at Machias the difference between the two sites follows the air temperature and the season more strongly than the ultrasonic gauge's own error does. The air terms in the table below hold any such difference between sites beside any sensor error, whereas the share sits near 0 for the radar, so a share near 1 would mark a gauge whose published readings keep the whole uncorrected error.

<details>
<summary>Every value as a table</summary>

<!-- tidemark-temperature-network -->

Each low-cost gauge against its nearest NOAA station, the distance in kilometers, the air term and its 95% interval in millimeters per degree Celsius, the daily and the seasonal size at the passes in centimeters, and the share of the full correction and its 95% interval where the level the gauge publishes where it measures no distance gives its sensor's elevation.

| **Gauge** | **Station** | **Distance** | **Air** | **Interval** | **Daily** | **Seasonal** | **Share** | **Interval** |
|---|---|---|---|---|---|---|---|---|
| Chebeague Island | Portland | 11.5 | 0.67 | 0.16 to 1.19 | 0.7 | 5.9 | 0.03 | 0.00 to 0.07 |
| Damariscotta River, East Boothbay | Portland | 57.8 | −0.10 | −0.40 to 0.19 | 1.4 | 2.2 |  |  |
| Department of Marine Resources, Boothbay Harbor | Portland | 52.7 | 0.26 | 0.07 to 0.45 | 1.2 | 1.5 |  |  |
| Fore River, Portland | Portland | 5.3 | −0.01 | −0.43 to 0.37 | 0.8 | 2.9 | 0.31 | 0.18 to 0.43 |
| Jordan's Pier, Milbridge | Bar Harbor | 30.8 | 0.05 | −0.10 to 0.21 | 1.0 | 0.7 | 0.04 | 0.01 to 0.06 |
| Machias, radar | Cutler Farris Wharf | 20.2 | 1.28 | 0.73 to 1.79 | 0.3 | 6.0 | −0.01 | −0.08 to 0.05 |
| Machias, ultrasonic | Cutler Farris Wharf | 20.2 | 0.68 | 0.21 to 1.14 | 0.9 | 5.4 | −0.03 | −0.09 to 0.04 |
| Maine Maritime Museum, Bath | Portland | 43.3 | 1.35 | 0.57 to 2.05 | 0.8 | 7.4 |  |  |
| Port Clyde, St. George | Portland | 84.5 | −0.87 | −1.49 to −0.28 | 0.6 | 4.7 | −0.08 | −0.14 to −0.02 |
| Stonington Harbor | Bar Harbor | 45.1 | −0.32 | −0.56 to −0.04 | 0.7 | 2.3 | −0.04 | −0.07 to −0.01 |
| Town Pier, Jonesport | Cutler Farris Wharf | 33.5 | 0.47 | 0.01 to 0.90 | 0.2 | 3.6 |  |  |
| Verona Bridge, Bucksport | Bar Harbor | 50.4 | 1.32 | 0.81 to 1.80 |  |  | −0.01 | −0.05 to 0.03 |

<!-- /tidemark-temperature-network -->

</details>

## The Limits

<!-- tidemark-temperature-acoustic -->

Of the NOAA stations the gauges pair with, the station catalog names an acoustic sensor at Bar Harbor and Cutler Farris Wharf and a microwave sensor at Portland.

<!-- /tidemark-temperature-acoustic -->

An acoustic station's reading may carry an air temperature error of its own, which the difference then takes out of the gauge's, so a pair with an acoustic station reads the gauge's error less whatever error the station's sensor carries. The nearest station holding an air temperature sits as far from each gauge as the table's distance gives, with no limit set on it. At Town Pier, Jonesport, the gauge's level drops partway through its record, and the gauge's fitted tide reads part of that drop as a trend, so its row carries the drop as well as any sensor error. At Fore River, Portland, the sensor reads the bed rather than the water at low tide, and each tide fit there leaves out the readings at or below the bed's level.

Each gauge's own tide fit also solves for K1 and P1, whose speeds sit one cycle a year above and below the solar day's, and for S2, at twice the solar day's, so a daily error whose size changes with the season, or one repeating twice a day, falls partly into the gauge's fitted tide and out of the difference. Against a NOAA station, the air term, the daily size, and the share can therefore read smaller than the gauge's own error, whereas no tide is taken out of the difference between the ultrasonic gauge at Machias and the radar.

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>

[^panagopoulos2021]: Panagopoulos et al. 2021. "Assessment of an Ultrasonic Water Stage Monitoring Sensor Operating in an Urban Stream." *Sensors* 21(14): 4689. <https://doi.org/10.3390/s21144689>

[^theodoro2023]: Theodoro et al. 2023. "Low-Cost Ultrasonic Sensors for In-Field Experimentation Data Collection." *Ciência e Agrotecnologia* 47: e013422. <https://doi.org/10.1590/1413-7054202347013422>
