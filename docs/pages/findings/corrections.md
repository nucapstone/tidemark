# Corrections That Did Not Hold

Most corrections tried against the comparison of the Surface Water and Ocean Topography (*SWOT*) satellite with the gauges did not hold, and this page records each one so the next attempt starts from its result rather than repeating it. Each entry gives the question it asked, what was tried and why, what it found, and a verdict, grouped by what the correction went after. The corrections that held are carried elsewhere, the tide difference at Seavey Island on [The Comparison](../methods/comparison.md) and the level step at Jonesport on [Jumps at Known Changes](jumps.md), and each appears below as a link to its issue rather than restated.

## The Error Bar

<!-- tidemark-corrections-bar -->

The five anchors whose datum the comparison trusts hold 696 passes, with offsets from 1.4 to 6.0 cm and an RMSD of 6.2 cm over all of them, so the standard error of their mean offset taken across the gauges is 0.8 cm. A gain smaller than that across the anchors cannot be told from none, so it bounds every verdict below.

<!-- /tidemark-corrections-bar -->

## Reading a Verdict

- Failed means the correction failed a test it was held to or made a gauge worse
- Still open means it passed some of its tests and waits on one more, or on cycles the project has held back for it
- No verdict means it has not run, or ran without a clear answer
- Held means the correction is carried by the issue or the page its entry links

## The Corrections

Each row below is written by [`mise run docs:render`](../reproduce/tasks.md#docs) from the declaration of each correction beside the tables the package ships, which `mise run data:measure` computes again from the passes and the series a fresh clone fetches. A figure in a row is the statistic the shipped tables hold at the gauge the correction would move, over the gauge's unscreened passes and the cycles they span, read afresh at each render. The studies behind the verdicts ran on those tables and on source data a clone does not keep, so a verdict states its result in words wherever the shipped tables hold no figure to set beside it.

<!-- tidemark-corrections-table -->

| **Group** | **Correction** | **Verdict** | **Question** | **What It Found** | **Shipped Figures** |
|---|---|---|---|---|---|
| New Data | Daily Passes From the Calibration Orbit | Failed | Could the one-day repeat SWOT flew while it was new give many more chances to check it against the gauges? | No gauge in the catalog sat inside the swath, so the orbit gave no matchup to count |  |
| New Data | Pixel Cloud in Place of the Level 3 Map | Failed | Would the satellite's unprocessed high-rate readings match the gauges better than its cleaned 2 km map? | It matched worse at most anchors, with Bath off by meters from pixels the product itself flags as suspect for phase unwrapping, though it ran steadier at Seavey Island |  |
| New Data | ICESat-2 Heights as an Outside Check | Failed | Could a laser altimeter give an outside check on the water height near each gauge? | The apparent gain came from averaging each pass toward many overflights, and the gauge's datum got worse |  |
| New Data | Dropping Derived Level 3 Fields | Held | Can the stored Level 3 parts leave out the numbers the tables can work out again? | [Issue 526](https://github.com/nucapstone/tidemark/issues/526) |  |
| New Data | Rounding and Trimming the Stored Parts | No verdict | How much of the stored Level 3 and Level 2 data can go without changing an answer? | The millimeter integers held and cut the Level 3 store by 19.1 percent, not the 77 percent first measured against a different baseline, and dropping the five variables held and saved 9.9 percent of the Level 2 Expert subset. Neither is filed yet, and the summed height reaches 31.76 m, 1.0 m inside the integer's limit |  |
| Corrections Across Every Gauge | The Tide at Fort Point for Seavey Island | Held | Was the gauge at Seavey Island being compared with the wrong water? | [Issue 496](https://github.com/nucapstone/tidemark/issues/496) |  |
| Corrections Across Every Gauge | The Seavey Island Fix at Every Gauge | Failed | Does the Seavey Island fix work at the other gauges? | Only Fort Point qualifies, and the secondary stations made Portland worse, since their interpolated high and low waters add noise about as large as the tide difference itself | Portland has an RMSD of 7.5 cm over its 166 passes, cycles 1 to 59 |
| Corrections Across Every Gauge | Tide Models in Place of NOAA Predictions | Still open | Where no tide-prediction station stands nearby, can a model of the tides take its place? | It came close at Seavey Island, but the same models got the river at Bath badly wrong, so it stays open at Seavey Island alone ([Issue 496](https://github.com/nucapstone/tidemark/issues/496))[^szpilka2016] |  |
| Corrections Across Every Gauge | Permanent Tide and Pole Tide | Still open | Do the satellite and the gauges measure height from the same zero? | Lining the two zeros up helps a little, and the change is written and waits for a pull request to carry it ([Issue 170](https://github.com/nucapstone/tidemark/issues/170)) |  |
| Corrections Across Every Gauge | A Constant for Each Track | Failed | Is each of the satellite's repeated paths off by a fixed amount that could be subtracted? | It looked like a gain at first, then failed the test at each gauge and a shuffle control and made Machias worse, so it was set aside |  |
| Corrections Across Every Gauge | A Gauge's Error Predicted From Its Neighbors | Still open | If the satellite is off by some amount at nearby gauges, does that say how far off it is at the next one? | One version may still hold, and it gets a single test once each anchor has 25 passes of new data |  |
| Corrections Across Every Gauge | Splitting Gauge and Flyover Effects | Failed | Can each mismatch be split into the part the gauge causes and the part a flyover causes? | It looked good at the start, and every follow-up test failed |  |
| Corrections Across Every Gauge | Swapping the Cross-Calibration | Failed | Does part of the product's own calibration step add noise near the coast? | Nearly all of the gain showed only in the older cycles the change was found on, and none in the newer ones |  |
| Corrections Across Every Gauge | A Plane or Kriged Point Through the Samples | Failed | Would a smooth surface through a pass's scattered samples land closer to the gauge than their median? | It helped one gauge and hurt another by more than the tests allow |  |
| Corrections Across Every Gauge | Throwing Out Bad Passes by Data Snooping | Failed | Are a few bad flyovers throwing off every gauge's numbers? | Throwing them out changed almost nothing, but the passes it picked out led to the step at Jonesport |  |
| Corrections Across Every Gauge | Masking Pixels Over Dry Flats | No verdict | Near the shore, does the satellite sometimes measure land that the tide has uncovered? | Almost no samples fell on uncovered flats, and leaving them out dropped no pass, so the mask changes nothing |  |
| Corrections Across Every Gauge | Sea State and the Two Processing Eras | No verdict | Why do passes processed as they arrive give different residuals from the reprocessed ones, most of all in big waves? | The search narrowed the cause without naming it, so no correction follows yet. The step between eras is real at the new gauges too, from 1.2 to 5.3 cm at seven of them, but removing it as a constant made Eastport and two new gauges worse. No reference term and no crossover calibration moves by more than 0.3 cm between eras, so the step sits in the satellite's own height or in the editing of its Level 3 map[^dibarboure2022] |  |
| Corrections Across Every Gauge | Weather, Loading, and Water Pushed Toward the Gauge | Failed | Do air pressure, wind, river flow, and the load of the tide on the crust explain what is left between the satellite and the gauge? | None cleared its bar. Each gain fell short of its bar of 0.38 cm, and the sea state read from a buoy made Bar Harbor's datum worse. Retrying them on more data was closed for want of passes, since the pressure load alone would need about 711,000 |  |
| Corrections Across Every Gauge | Terms Inside the Satellite's Own Processing | Failed | Does an error left inside the satellite's own processing show up in the comparison with the gauges? | Each failed its own bar or harmed a gauge. The ionosphere term reached 2.11 cm at most and stopped there as too small to test, and the Level 2 and Level 3 blend gained 0.25 cm against the 0.38 it needed while worsening Bar Harbor's datum |  |
| Corrections Across Every Gauge | Errors in the Gauge's Own Sensor | Failed | Is part of the mismatch an error in the gauge's sensor, not in the satellite? | No term cleared its bar, and reading the flags again changed the anchors' RMS by only 0.028 cm |  |
| Corrections Across Every Gauge | Tide Heads From Other Models and Fields | Failed | Would another model or field of the tide give a better head between the satellite's pixels and the gauge than the NOAA tables? | None cleared its bar. The transfer from the pixels made the anchors 3.6 cm worse, and the other four changed them by 0.2 cm or less in either direction |  |
| Corrections Across Every Gauge | Better Datums From Other Gauges | Failed | Can a gauge's datum offset be estimated better than by the plain median of its passes? | None passed. The stack of three estimates gained 0.49 cm against the 0.50 it needed and made one gauge's datum worse, and weighting the references by inverse variance lost 0.07 cm, since it moved the offset away from the median the score reads |  |
| Corrections Across Every Gauge | Quick Screens on the Pass Itself | Failed | Does some cheap property of a pass say when it is wrong? | Every screen failed or moved no pass. The closest, a gap-age rule, cut the lab gauges' datum RMS from 4.80 to 2.16 cm and then made Chebague Island's datum worse |  |
| Outside Signals | A Sea-Level Map From Other Satellites | Failed | Could a gridded sea-level map built from other satellites show where this satellite goes wrong? | Checking against it made every gauge look worse |  |
| Outside Signals | The Second Altimeter as a Check | Failed | Does the satellite's second, nadir altimeter show the same step between the two processing eras? | A first look found no connection worth following, so it stopped there |  |
| Outside Signals | Six Physical Models of the Residual | Failed | Can the physics of the gauges and of the radar explain what remains of the mismatch? | None of the six changed the numbers |  |
| Outside Signals | Daily Land Motion From GNSS | Failed | Is the ground rising and sinking enough to explain the gap between gauge and satellite? | The correction ran opposite to the residuals and made them slightly worse[^blewitt2018][^blewitt2016] |  |
| Outside Signals | Partner Gauges on the Same Overpass | Still open | If nearby gauges disagree with the satellite in the same way on one flyover, can that be subtracted at Portland and Bar Harbor? | The full run helped Bar Harbor a lot, and it waits for new cycles from 60 on for its one confirming test. Run forward in time, it passed at both gauges, with gains of 0.64 and 0.69 cm | Bar Harbor has an RMSD of 5.2 cm over its 167 passes, cycles 1 to 59; Portland has an RMSD of 7.5 cm over its 166 passes, cycles 1 to 59 |
| Outside Signals | Beams and Synthetic Controls From Neighboring Gauges | Still open | Can a weighted blend of neighbors' errors on the same flyover predict the error at a gauge better than a plain average? | The canceller gained 0.86 cm and the synthetic control 0.44, and no shuffle of the flyovers reached the canceller's gain in 9,999 tries. At gauges they were not fitted on, the beam gained 0.42 cm and cleared the transfer bar but not the strict one, while the synthetic control fell short (0.92 cm against 1.09). The cycles that would confirm them are not yet published |  |
| Outside Signals | A Coastal Strip as Its Own Check | No verdict | Can the satellite's error near the coast be read from its own samples, with no gauge at all? | It is designed and not run, and it would pass only if most of the shared error comes from SWOT near the coast |  |
| Outside Signals | Screening by Radar Backscatter | Failed | Can samples whose radar echo does not look like open water be thrown out? | It made the anchors worse in both the cycles it was designed on and the newer ones, and it failed at the anchors and at the other gauges alike, since backscatter near the coast differs from open water by where it is measured, not by a bad pass |  |
| Gauges That Moved | Jonesport's Level Step | Held | Did the sea at Jonesport really drop in October 2025? | [Issue 513](https://github.com/nucapstone/tidemark/issues/513) |  |
| Gauges That Moved | Leveling Jonesport Across Its Step | Held | Does moving Jonesport's older readings onto the level the gauge holds now bring it closer to the satellite? | [Issue 529](https://github.com/nucapstone/tidemark/issues/529) |  |
| Gauges That Moved | Scanning Every Gauge for Steps | Failed | Do other gauges have unrecorded steps like Jonesport's? | A few gauges do have steps, and leveling them automatically made the comparison worse, so the real steps still wait for any later check |  |
| Gauges That Moved | Cutler's Summer Dip | No verdict | Did the gauge at Cutler, one of the five anchors, shift in the summer of 2026? | The dip could not be confirmed, and the satellite flew over only a few times in that stretch | Cutler Farris Wharf has a median offset of 2.0 cm over its 138 passes, cycles 1 to 59 |
| Gauges That Moved | Small Fixes at Eastport and Machias | No verdict | Were three small fixes for single gauges worth keeping? | No cycle brought enough data to prove any of the three, so all three are proposed for retirement | Eastport has a median offset of 1.4 cm over its 115 passes, cycles 1 to 59 |
| Gauges That Moved | Drift Against the Nearest Anchor | No verdict | Do some gauges drift against the nearest anchor, apart from the steps already found? | It found drift, but a robust fit and a least-squares fit disagreed at Cape Neddick and at Bath's second segment, two gauges span under a year with no seasonal terms, and Bath is a river gauge, so the rates name a later correction and change no score |  |
| The River Gauges at Bath | Sasanoa Tide Tables at Bath | Still open | Is the error at Bath mostly the tide running differently up the river? | Allowing for it nearly halved Bath's error and missed the pass mark by a hair, so new cycles can settle it[^baranes2026] | Maine Maritime Museum, Bath has a median offset of 7.1 cm over its 83 passes, cycles 1 to 59 |
| The River Gauges at Bath | Measured Head From the Nearest Gauge | Still open | Can the Seavey Island fix be repeated with the real water level at the nearest gauge in place of a prediction? | It helped Bath a lot and hurt Cutler, so it stays promising at Bath alone[^baranes2026] | Maine Maritime Museum, Bath has an RMSD of 20.1 cm over its 83 passes, cycles 1 to 59 |
| The River Gauges at Bath | SWOT's River Product at Bath | No verdict | Would the satellite's river product match the gauge at Bath more closely than its ocean product? | Too few flyovers held enough good river readings to tell[^baranes2026] |  |
| The River Gauges at Bath | The Gauge's Own Tide as a Predictor | Failed | Is the satellite off by more at high tide than at low tide, or the other way around? | Only Eastport hinted at it, and not by enough, so this version was closed |  |
| Judging a Result | The Tests and the Held-Back Data | No verdict | With this many ideas tried on this little data, how does a result avoid fooling the people who found it? | These tests are what every verdict on this page was judged by, and they correct nothing themselves |  |
| Judging a Result | Datum-Free Spread | No verdict | Can a score be set so that small real gains are easier to see? | The standard error shrank, though not enough to show a gain of a centimeter or less |  |
| Judging a Result | Camp Ellis as a Sixth Anchor | Still open | Would a sixth trusted gauge make every result surer? | A copy of Portland helped as much, so it stays undecided until the gauge's survey record arrives | Saco River at Camp Ellis near Saco has a median offset of 3.5 cm over its 164 passes, cycles 1 to 59; Saco River at Camp Ellis near Saco has a median absolute deviation of 3.4 cm over its 164 passes, cycles 1 to 59 |
| Judging a Result | New Gauges as an Outside Test | Failed | Does a correction that helps the anchors also help gauges it was never fitted on? | None passed. Most cleared the gain bar and then made a gauge's datum worse: Cape Neddick for the partner pairs and the common stack, Sewells Point for the southern set, whose gain it otherwise held at every drop-one test, and Eastport and two new gauges for the era constant. The partner pairs outside Maine gained nothing |  |

<!-- /tidemark-corrections-table -->

## Retrying With More Data

A correction that failed with no harm, and whose gain at the passes it had was too small to tell from none, could still hold with more passes. Each was checked for how many anchor passes it needed to detect its own expected gain at 80 percent power, against the 675 passes the cached cycles 1 to 58 hold at the anchors. None could be retried, and each is closed with nothing run. Cycles 60 and later are not published at Level 3 yet, and the first of them would add about 25 passes at each anchor only around cycle 73.

| **Correction** | **Passes it needs** | **Passes it has** |
|---|---|---|
| Daily land motion from GNSS | 293,385 | 670 |
| Seven-level site transfer | 4,886 | 670 |
| Pressure load | 711,488 | 448 |
| Pressure load, forward chain, at all anchors | 7,861 | 448 |
| Pressure load, forward chain, at East Boothbay | 95 | 35 |
| Pressure term cross-fitted from the barometer | 50,038 | 675 |
| Sea state held at its median | 7,843 | 675 |
| One shared drag form | 3,065 | 675 |
| Coherent cells, forward chain | 2,665 | 542 |
| Coherent cells, transfer test | 2,117 | 272 |
| Eastport rest term | 1,238 | 542 |
| Unit admittance, with a fix for its harm | 899 | 542 |

Five more would need more than any number of passes, because their expected gain is zero: the buoy's squared wave height, the orbit-maneuver screen, the fog screen, the solid earth tide, and the nadir gap fill. The Eastport rest term cannot clear its bar at any number of passes, since its ceiling on the test is under the bar for a one-gauge arm. The stack held out on cycles 60 and later needs 120 anchor passes that no fetched data holds.

[^szpilka2016]: Szpilka et al. 2016. "Improvements for the Western North Atlantic, Caribbean and Gulf of Mexico ADCIRC Tidal Database (EC2015)." *Journal of Marine Science and Engineering* 4(4): 72. <https://doi.org/10.3390/jmse4040072>

[^dibarboure2022]: Dibarboure et al. 2022. "Data-Driven Calibration Algorithm and Pre-Launch Performance Simulations for the SWOT Mission." *Remote Sensing* 14(23): 6070. <https://doi.org/10.3390/rs14236070>

[^blewitt2018]: Blewitt et al. 2018. "Harnessing the GPS Data Explosion for Interdisciplinary Science." *Eos* 99. <https://doi.org/10.1029/2018EO104623>

[^blewitt2016]: Blewitt et al. 2016. "MIDAS Robust Trend Estimator for Accurate GPS Station Velocities Without Step Detection." *Journal of Geophysical Research: Solid Earth* 121(3): 2054–2068. <https://doi.org/10.1002/2015JB012552>

[^baranes2026]: Baranes et al. 2026. "Supporting Coastal Flood Forecasting and Community-Led Adaptation With Tide Gauges, Community Science and Youth Engagement." *Frontiers in Climate* 8: 1757212. <https://doi.org/10.3389/fclim.2026.1757212>
