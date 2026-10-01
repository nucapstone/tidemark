# Plotting Conventions

Every matplotlib and seaborn figure in *Tidemark* keeps to the conventions below, so a chart reads as clearly as well-formatted code and the stakeholder or a peer interprets it from the site page without the surrounding prose. The figure a function writes to `docs/pages/figures/` is the figure the site embeds. The palette and the type stack come from `visual-identity.md`, the theme lives in `tidemark.figures.theme`, and the helpers every chart finishes with live in `tidemark.figures.charts`, so this file describes both rather than restating either.

## Library Choice

| **Reach For** | **When** |
|---|---|
| seaborn on top of matplotlib | A statistical plot, because seaborn's defaults handle styling, palettes, and scaling without ceremony |
| Raw matplotlib | A chart type seaborn lacks, such as custom subplots, a dual axis, manual annotation, or a time series with reference lines at the pass instants |

## Sharing the Drawings’ Voice

A figure carrying a measured result and a schematic explaining an idea sit on the same pages, so the figure adopts the chrome the schematics already set at `visual-identity.md` → The Tide Recorder. Axes take the rails and their ladder of ticks, a series takes the trace’s weight and color, a satellite reading takes the open ring, and an uncertainty takes the bar. What separates them is the claim rather than the style, so a figure states its source in the sentence before it and a schematic says plainly that it draws no result.

## Chart Theme

`Theme` in `tidemark.figures.theme` holds the style every chart shares, gathered from the palette, the `Faces` record naming the face each kind of text takes, which the site reads as well, and the `Chrome` record naming the width of each mark, and its `params` builds the rcParams matplotlib reads from them, so no hex is written a second time. A figure is drawn through `Chart` in `tidemark.figures.charts`, which holds the theme in force through `matplotlib.rc_context`, the way [matplotlib documents](https://matplotlib.org/stable/users/explain/customizing.html) for changing the rcParams in one block, so every chart drawn inside it shares one look and nothing it sets reaches code outside it.

| **Choice** | **Value** | **Reason** |
|---|---|---|
| Background | Dark, the palette's near black `dark` | *The site's dark ground, which the saved file keeps because `savefig.facecolor` takes the figure's own color by default* |
| Titles | Young Serif, `Faces.title`, through `Chart.label`, in the one regular weight it carries | *The site's display face, so a chart's title reads like the page's headings* |
| Axis labels, legends, and annotations | Literata, `Faces.text`, the theme's default family | *The site's body face, so the words on a chart read like the page around it* |
| Tick values | JetBrains Mono, `Faces.numerals`, through `Chart.label` | *The site's code face, whose numerals share one width, so tick values line up down an axis* |
| Categorical order | `Palette.series`, taken in turn through `Palette.series_hexes` | *A cool hue beside a warm or a violet one, so adjacent series stay distinct* |
| State colors | Eureka for a warning, Apricot for a failure or a rejected reading | *Kept out of the series so a series is never colored like an alarm* |
| Size | 960 by 540 points, `Theme.plate`, one drawing plate wide, with tick values at 16 points, axis labels a step larger, and the title a step larger again | *A point on a chart draws as one unit does on a drawing, and the text stays legible at the width of the site's text column* |
| Chrome | The rails, the ladder of ticks, the trace, the open ring, and the leader a label draws back to its point, at the widths the `Chrome` record declares under the names `paint.ts` gives the same marks, which `repo:audit` holds together | *The drawings' own marks, per Sharing the Drawings' Voice* |
| Layout | Constrained layout, through `figure.constrained_layout.use` | *Keeps titles, labels, and grid rows apart without a call in each builder* |

```python
chart = Chart(name="portland_residuals.png")

with chart.drawn() as (_, ax):
    sns.histplot(residuals_df, x="residual_m", ax=ax, bins="auto", kde=True)
    chart.label(ax, title="How the Residuals Spread at Portland", xlabel="Residual (m)")
```

seaborn reads the same rcParams, and its `color_palette()` called with no argument returns the colors of `axes.prop_cycle`, so a seaborn call inside the block takes the series with no `sns.set_palette`.

The three faces ship with the package under `src/tidemark/figures/fonts/`, one directory per family holding its Regular file beside the SIL Open Font License it is published under, Young Serif as [Google Fonts](https://fonts.google.com/specimen/Young+Serif) builds it, Literata from the release files of its [project](https://github.com/googlefonts/literata), and JetBrains Mono from the font files of its [project](https://github.com/JetBrains/JetBrainsMono). Building the theme registers them with matplotlib through `Faces.register`, ahead of any copy of the same family the machine has installed, so a chart renders in the same faces on every machine whatever it has installed, and a re-render reproduces the committed figure.

### No `sns.set_style` or `sns.set_theme`

- Neither call appears anywhere, because both overwrite any rcParams set before they run, which silently undoes the dark theme and renders subsequent charts on a white background with seaborn's default sans-serif
- A tutorial's `sns.set_style("whitegrid")` before a pairplot is omitted rather than copied through
- The rule covers every figure-level helper (*`sns.pairplot`, `sns.catplot`, `sns.relplot`, `sns.displot`*) as well as the axes-level calls

## The Chart

`Chart` in `tidemark.figures.charts` is one figure a page embeds, named for the file it is written to under `docs/pages/figures/`, and it finishes every chart, because matplotlib has no rcParam naming a font family for a title or for tick values alone.

| **Every Chart** | **Call** |
|---|---|
| Draws a figure under the theme and writes it in the format its name's suffix gives once the block ends, where an error inside the block writes nothing | *`with chart.drawn(nrows=..., ncols=...) as (figure, axes):`* |
| Sets its title in Young Serif and its tick values in JetBrains Mono, keeping the axis labels and the legend in Literata | *`chart.label(ax, title=..., xlabel=..., ylabel=...)`, where a label left out keeps the text a plotting call wrote* |
| Holds the theme in force for a figure seaborn builds itself, which is written through `save` | *`with chart.themed():`, then `chart.save(grid.figure)`* |

Saving closes the figure, which keeps a builder that draws several charts from holding every one open, and constrained layout keeps each axis label inside the saved file.

### Figure-Level Seaborn Helpers

A figure-level helper (*`sns.pairplot`, `sns.catplot`, `sns.relplot`, `sns.displot`, `sns.jointplot`*) builds its own figure and returns a `PairGrid`, `FacetGrid`, or `JointGrid` rather than a single `Axes`, so it draws inside `themed` rather than `drawn`, each of its axes is labeled in turn, and the grid is saved through `grid.figure`. Its legend needs nothing, because a legend keeps Literata, the theme's default family:

```python
chart = Chart(name="residuals_by_station.png")

with chart.themed():
    grid = sns.relplot(residuals_df, x="pass_time", y="residual_m", hue="station", kind="line")
    for ax in grid.axes.flat:
        chart.label(ax)
    chart.save(grid.figure)
```

## Chart-Type Selection

Pick the chart type that answers the question being asked rather than the one that looks impressive.

| **Question Shape** | **Chart** |
|---|---|
| How does a gauge's water level move across a pass? | Lineplot with a vertical reference line at the instant |
| How do the residuals spread for one gauge? | Histogram with KDE overlay |
| Are there outlier passes? | Boxplot or stripplot, one box per station |
| How does SWOT height relate to gauge height? | Scatter with the identity line and a fitted line |
| How do residuals vary by station or by tidal range? | Boxplot, violin, or stripplot by category |
| How does the elevation estimate settle with more passes? | Lineplot of the running estimate against pass count |
| How do several quantities relate pairwise? | Pairplot or correlation heatmap |
| Where do the gauges and the swath sit on the coast? | The network map in `tidemark.figures.network`, set on the coast the site draws in the Mercator projection through matplotlib's function scale, with no mapping dependency |

A residual histogram per station and a running-estimate line answer the project's own question most often, so reach for those first.

## Figure Size and Layout

- Single-panel charts inherit the plate's 960 by 540 points from the theme and set nothing
- `figsize` is passed, in inches, only when the chart needs the room (*a heatmap across twenty stations, a year of six-minute readings on a wide panel*) or a multi-panel grid needs an aspect
- Constrained layout keeps a grid's titles and tick labels apart, so no builder pads its rows

```python
chart = Chart(name="residual_histograms.png")

with chart.drawn(nrows=2, ncols=2) as (_, axes):
    for ax, station in zip(axes.flat, stations):
        sns.histplot(residuals_df.filter(pl.col("station") == station), x="residual_m", ax=ax, kde=True)
        chart.label(ax, title=station)
```

## Titles, Labels, and Units

| **Element** | **Rule** | **Example** |
|---|---|---|
| Title | Title case, naming what the chart shows in human terms | *"Water Level at Portland Across the August Passes"* rather than *"plot1"* |
| Axis label | The variable and its unit | *"Residual (m)"*, *"Distance From Gauge (m)"* |
| Height axis | The vertical reference in the label, because a reader comparing two figures needs to know both sit on one surface | *"Water Level (m, NAVD88)"* |
| Font | Young Serif for the title and JetBrains Mono for tick values, both through `Chart.label` rather than direct `ax.set_*` calls, and Literata everywhere else, passing only `title` when the seaborn default label is right | |

## Color and Palette

| **Quantity** | **Palette** |
|---|---|
| *An unordered category, such as a station* | The project's categorical order |
| *An ordered or numeric quantity, such as a height or a distance* | A sequential palette (*`mako`, `viridis`*) |
| *A value with a meaningful zero, such as a residual or a SWOT-minus-gauge difference* | A diverging palette (*`coolwarm`, `RdBu`*) with `center=0` and symmetric `vmin` and `vmax` |

Every heatmap calls `ax.grid(False)` after `Chart.label`, since the theme's `axes.grid` otherwise draws dotted gridlines through the cells.

## Annotations and Reference Lines

| **Add** | **Example** |
|---|---|
| A reference line where it anchors the eye on a meaningful threshold | *`ax.axhline(0, color=palette.colors["muted"], linestyle="--", linewidth=1)` on a residual plot, `ax.axvline(pass_instant, color=palette.colors["cashmere"], linewidth=1)` on a water level series, with `palette` as `Palette.shipped()`* |
| An annotation on a point that is the substance of the chart | *The surveyed elevation on a running-estimate plot, the pass a quality flag rejected, the estuary gauge whose residual runs largest* |

Never annotate every point, because an annotation on every point leaves no point standing out, unless the label is the value the chart exists to show, as each gauge's passes per cycle is on the network map. `Placement` in `tidemark.figures.placement` sets such labels, keeping each one clear of the key, the marks, and the labels before it, and nearer its own point than any other or else tied back to it by `Theme.leader`.

## Embedding on the Site

Each figure is committed under `docs/pages/figures/` at a name that starts with its subject (*`portland_pass_matchup.png`, `residuals_by_station.png`*), and a page embeds it as a plain Markdown image with a relative path, so it scales to the column the way a drawing does. From a page inside a section, the embed reads:

```markdown
![Water level at Portland across the August passes](../figures/portland_pass_matchup.png)
```

The interpretation paragraph under the embed follows `writing-style.md` → Results Prose, and the task or subcommand that regenerates the figure is named in the sentence before it, so a reader goes from the picture to the command in one line.

## Common Mistakes to Avoid

| **Mistake** | **Instead** |
|---|---|
| Plotting before checking shapes, so a scatter of every pixel in a granule is unreadable | *Subset to the pixels near the gauge first* |
| Too many subplots in one figure | *Six panels is the cap, so twenty stations take a boxplot by station rather than twenty histograms* |
| Letting matplotlib pick histogram bins, whose default of 10 hides bimodality or skew | *`bins=30` or `bins="auto"`* |
| Mixing vertical references on one axis | *The geodesy step runs before the figure builder does* |
| A heatmap without annotation | *`annot=True` when the matrix is small enough* |
| `plt.savefig` after `plt.show`, which clears the figure under some backends | *A builder saves and never shows* |
| Skipping the interpretation | *The paragraph under the chart is the other half of the answer* |
