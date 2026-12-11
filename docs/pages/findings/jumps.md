# Jumps at Known Changes

A change in how the Surface Water and Ocean Topography (*SWOT*) passes were processed, or in a gauge's own sensor, can move every residual after it by one step, so a gauge's offset averaged across the change would mix two levels. The `jumps` table measures how far SWOT less the gauge moves across each known change, from the same samples [The Spread of the Errors](offsets.md#the-spread-of-the-errors) pools, which [`mise run data:measure`](../reproduce/tasks.md#data) computes again from the passes and the series a fresh clone fetches and `mise run docs:render` writes here.

## The Known Changes

Each Level 2 pass names how it was processed in the second letter of its composite release identifier, `crid`, which JPL's user handbook spells `G` for a reprocessed pass and `I` for one processed as it arrived (§5.4.1)[^swot2025]. Each Level 3 pass carries the same split as its `temporality`, `reproc` or `forward`, beside its `product_version`[^aviso2024]. Hay and colleagues found the reprocessed version C of the Level 2 product moved SWOT's mean difference from GNSS buoys by about 10 cm against version B[^hay2025], so a switch from one processing to the next can move the residuals at every gauge together. The table reads each switch from the passes themselves, spanning the days from the last pass of one processing to the first of the next. On Level 3 the last reprocessed pass is pass 35 of cycle 32, on 2025-04-29, and the first forward pass is pass 214 of the same cycle, on 2025-05-05, so the switch comes before the Level 2 processing beneath the files moves from Version C to Version D after pass 223, as [Level 3's Differences](../data/swot.md#level-3-s-differences) sets out. Pass 214 falls on the switch's last day and is left out, so every pass in the window after the switch follows both changes and the Level 3 jump measures them together.

The two sensors at Machias were both raised between 2024-09-27 and 2024-10-02, and the radar was replaced on 2025-10-20, as the gauge's installation history on the Hohonu dashboard records them. Town Pier in Jonesport dropped the same day, and no record the project reads gives a cause. `changes.toml` beside the shipped tables declares each, and a sensor change is measured at its own gauge alone.

## Measuring a Jump

1. Each sample's difference from its gauge is the departure [The Spread of the Errors](offsets.md#the-spread-of-the-errors) sets out, SWOT less the gauge at the sample's instant less the gauge's median, read once with the product's last correction applied and once with it left out
2. The window before a change ends on its first day and the window after starts on the day after its last, so neither holds a day the change spans
3. Both windows hold the same whole repeats of the 21-day orbit, four by default through the `jump-cycles` setting, or as many as the shorter side spans, so each track is crossed about as often on either side
4. The jump is the median difference over the window after less the median over the window before, and a jump stands only where each window holds at least `min-passes` passes
5. The 95% interval holds the middle of the jumps that 1,000 resamples give, each drawing the passes on either side whole with replacement, since most of a pass's error varies slowly across long distances[^hay2025], so the samples of one pass do not count as independent

## The Jump at Each Change

The figure below sets a row for each gauge along the coast, each change that measures a jump there drawn as a hill whose foot spans the jump's 95% interval and whose peak stands at the jump. A press on a gauge's row opens a band beneath it that sets every change of that gauge on one centimeter axis, a bar from 0 to each jump with its interval drawn as a whisker under the bar, and picks the gauge on every other Findings page, as the filter at the foot of the window does.

## The Processing Switches

<!-- tidemark-jumps-switched -->

With each product's last correction applied, no switch from reprocessed to forward passes moves SWOT less the gauge across every gauge by more than 1.6 cm, and each 95% interval holds zero. With the correction left out, the Level 2 Unsmoothed heights drop by 22.5 cm across the switch, by between 6.2 and 46.1 cm, so the crossover correction of the forward passes takes up a step their uncorrected heights make. The jump at each gauge spreads wider, since its windows hold 4 to 16 passes where the windows across every gauge hold 14 to 36, and with the correction applied the jumps below leave zero outside their intervals:

- 4.8 cm on Level 3 Unsmoothed at Cutler Farris Wharf, over 10 passes before and 11 after
- −21.0 cm on Level 2 Unsmoothed at Maine Maritime Museum, Bath, over 5 passes before and 5 after
- −26.6 cm on Level 3 Unsmoothed at Maine Maritime Museum, Bath, over 4 passes before and 4 after

<!-- /tidemark-jumps-switched -->

<details>
<summary>Every value as a table</summary>

<!-- tidemark-jumps-switches -->

| **Change** | **Product** | **From** | **To** | **Window** | **Passes** | **Applied** | **Left Out** |
|---|---|---|---|---|---|---|---|
| reproc to forward | Level 3 Unsmoothed | 2025-04-29 | 2025-05-05 | 84 days | 34 and 36 | 1.4 (−0.4 to 3.1) | −6.3 (−21.5 to 10.9) |
| reproc to forward | Level 2 Unsmoothed | 2025-05-17 | 2025-05-26 | 84 days | 30 and 36 | −0.0 (−2.1 to 1.8) | −22.5 (−46.1 to −6.2) |
| reproc to forward | Level 2 Expert | 2025-05-17 | 2025-05-26 | 84 days | 14 and 19 | 1.6 (−1.5 to 3.7) | −4.4 (−43.6 to 27.0) |

<!-- /tidemark-jumps-switches -->

</details>

## The Sensor Changes

<!-- tidemark-jumps-raised -->

The change named *Both sensors raised* left zero inside each gauge's 95% interval with the crossover correction applied, the residual at Machias, radar on Level 2 Unsmoothed moving by 2.7 cm and the residual at Machias, ultrasonic on Level 2 Unsmoothed moving by −9.0 cm over 5 to 7 passes a side, whereas Level 3 Unsmoothed holds too few passes to reach `min-passes` on at least one side.

The change named *Level dropped, cause unknown* left zero outside its gauge's 95% interval with the crossover correction applied, the residual at Town Pier, Jonesport on Level 2 Unsmoothed moving by 40.6 cm and the residual at Town Pier, Jonesport on Level 3 Unsmoothed moving by 42.8 cm over 9 to 12 passes a side.

<!-- /tidemark-jumps-raised -->

No jump is measured at the replacement of the radar at Machias on 2025-10-20, since the radar's series holds no reading from 2025-08-05 until that afternoon, leaving too few passes in the window before it.

<!-- tidemark-jumps-dropped -->

Town Pier in Jonesport dropped 39.3 cm against Cutler Farris Wharf on 2025-10-20, for a cause no record the project reads gives, as [Levels Published High](statistics.md#levels-published-high) sets out from its neighbor and its passes.

<!-- /tidemark-jumps-dropped -->

The switches agree with placing that step in the gauge, since each falls months before it and moves SWOT less the gauge across every gauge by far less than that step, as [The Processing Switches](#the-processing-switches) sets out.

<details>
<summary>Every value as a table</summary>

<!-- tidemark-jumps-sensors -->

| **Change** | **Gauge** | **Product** | **From** | **To** | **Window** | **Passes** | **Applied** | **Left Out** |
|---|---|---|---|---|---|---|---|---|
| Both sensors raised | Machias, radar | Level 2 Unsmoothed | 2024-09-27 | 2024-10-02 | 84 days | 7 and 5 | 2.7 (−15.9 to 14.1) | 22.4 (−20.7 to 78.4) |
| Both sensors raised | Machias, ultrasonic | Level 2 Unsmoothed | 2024-09-27 | 2024-10-02 | 84 days | 7 and 5 | −9.0 (−24.0 to 0.5) | 11.9 (−21.5 to 64.3) |
| Level dropped, cause unknown | Town Pier, Jonesport | Level 3 Unsmoothed | 2025-10-20 | 2025-10-20 | 84 days | 10 and 12 | 42.8 (35.8 to 48.6) | 72.5 (−48.0 to 121.9) |
| Level dropped, cause unknown | Town Pier, Jonesport | Level 2 Unsmoothed | 2025-10-20 | 2025-10-20 | 84 days | 9 and 10 | 40.6 (35.4 to 45.7) | 62.2 (−32.9 to 119.6) |

<!-- /tidemark-jumps-sensors -->

</details>

[^swot2025]: SWOT 2025. "SWOT Level 2 KaRIn Low Rate Sea Surface Height Data Product." Version D. *NASA Physical Oceanography Distributed Active Archive Center*. <https://doi.org/10.5067/SWOT-SSH-D>.

[^aviso2024]: AVISO/DUACS 2024. "SWOT Level-3 SSH Unsmoothed." Version 3. *CNES*. <https://doi.org/10.24400/527896/A01-2024.003>.

[^hay2025]: Hay et al. 2025. "In Situ Geometric Validation of SWOT Satellite Observations in Bass Strait, Australia." *Earth and Space Science* 12(8): e2025EA004326. <https://doi.org/10.1029/2025EA004326>
