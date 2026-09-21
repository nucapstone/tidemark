# Plotting Conventions

Every matplotlib and seaborn figure in *Tidemark* keeps to the conventions below, so a chart reads as clearly as well-formatted code and the stakeholder or a peer interprets it from the site page without the surrounding prose. The figure a function writes to `docs/pages/figures/` is the figure the site and the report embed. The palette and the type stack come from `visual-identity.md`, and the theme below is written down here until `src/tidemark/figures/` lands with the first figure and becomes the one place it lives.

A drawing another library renders takes the palette rather than this theme, since the rcParams below reach matplotlib alone. `Graph.draw` in `tidemark.pipeline` is the one such drawing today, reading each color it uses from `Palette.shipped()` by name and passing the near black as the Graphviz background, the primary as each box's fill, the light neutral as its text, and the mid gray as the arrows between them.

## Library Choice

| **Reach For** | **When** |
|---|---|
| seaborn on top of matplotlib | A statistical plot, because seaborn's defaults handle styling, palettes, and scaling without ceremony |
| Raw matplotlib | A chart type seaborn lacks, such as custom subplots, a dual axis, manual annotation, or a time series with reference lines at the pass instants |

## Sharing the Drawings’ Voice

A figure carrying a measured result and a schematic explaining an idea sit on the same pages, so the figure adopts the chrome the schematics already set at `visual-identity.md` → The Tide Recorder. Axes take the rails and their ladder of ticks, a series takes the trace’s weight and color, a satellite reading takes the open ring, and an uncertainty takes the bar. What separates them is the claim rather than the look, so a figure states its source in the sentence before it and a schematic says plainly that it draws no result.

## Chart Theme

A single `plt.rcParams.update(...)` call in the shared module drives the look of every chart, and each figure builder imports the module rather than restating the theme. No function resets the theme partway through, so every figure drawn after the import shares one look.

| **Choice** | **Value** | **Reason** |
|---|---|---|
| Background | Dark, the near black `#1a1a1a` | *The site's dark ground, and `savefig.facecolor` keeps it on the PNG the site embeds* |
| Titles and axis labels | Literata, the project's body face, through `apply_serif` | *One serif across the page and the figure on it* |
| Tick values, legend text, body text | Avenir Next, falling through Helvetica Neue, Helvetica, and Arial | *The macOS humanist sans-serif that pairs with Literata, with a chain that covers a reader's Linux machine* |
| Categorical cycle | The order `visual-identity.md` → Categorical-Viz Order sets | *A cool hue beside a warm or a violet one, so adjacent series stay distinct* |
| State colors | Eureka for a warning, Apricot for a failure or a rejected reading | *Kept out of the cycle so a series is never colored like an alarm* |
| Default figure size | `(14, 8)` | *Single-panel charts inherit it, and grids and long time series set their own* |

```python
PALETTE = {
    "apricot"     : "#e8876f",
    "cashmere"    : "#e3c3a3",
    "celadon"     : "#8cc5a3",
    "chambray"    : "#7db3e0",
    "eureka"      : "#e8c840",
    "seacaller"   : "#4b8488",
    "toronto"     : "#5069ad",
    "ube"         : "#8a80cb"
}

plt.rcParams.update({
    "axes.edgecolor"    : "#535353",
    "axes.facecolor"    : "#1a1a1a",
    "axes.grid"         : True,
    "axes.labelcolor"   : "#f2f1ee",
    "axes.labelsize"    : 10,
    "axes.spines.right" : False,
    "axes.spines.top"   : False,
    "axes.titlesize"    : 13,
    "axes.titleweight"  : "semibold",
    "figure.dpi"        : 150,
    "figure.facecolor"  : "#1a1a1a",
    "figure.figsize"    : (14, 8),
    "font.family"       : "sans-serif",
    "font.sans-serif"   : ["Avenir Next", "Helvetica Neue", "Helvetica", "Arial"],
    "font.serif"        : ["Literata", "Georgia", "Palatino"],
    "font.size"         : 9,
    "grid.alpha"        : 0.5,
    "grid.color"        : "#535353",
    "grid.linestyle"    : ":",
    "savefig.facecolor" : "#1a1a1a",
    "text.color"        : "#f2f1ee",
    "xtick.color"       : "#999999",
    "xtick.labelsize"   : 8,
    "ytick.color"       : "#999999",
    "ytick.labelsize"   : 8
})

sns.set_palette([PALETTE[name] for name in ("toronto", "cashmere", "celadon", "ube", "chambray", "seacaller")])
```

The eight hexes in `PALETTE` are the categorical colors `visual-identity.md` declares under its role tokens, where `toronto` is `primary`, `cashmere` is `secondary`, `celadon` is `success`, `chambray` is `cool`, `ube` is `violet`, `seacaller` is `teal`, `eureka` is `warning`, and `apricot` is `critical`, so a palette change lands in that file first and reaches this block second. `Palette.shipped()` in `tidemark.identity.schemas` now declares those hexes, the four neutrals, and each ramp step once, and its `colors` property names every one of them, which is where `Graph.draw` already reads the four it uses and where the theme module reads them when it lands, rather than either one restating the block above.

`plt.rcParams.update(...)` is the source of truth for the theme, and `sns.set_palette(...)` only sets the categorical color cycle without touching typography or backgrounds, so matplotlib's rcParams remain the values every later seaborn call reads. A font missing on a reader's machine falls through the chain silently, so the figure the site embeds is the one rendered here and committed, and a re-render elsewhere is allowed to differ in typeface without counting as a reproducibility failure.

### No `sns.set_style` or `sns.set_theme`

- Neither call appears anywhere, because both overwrite any rcParams set before they run, which silently undoes the dark theme and renders subsequent charts on a white background with seaborn's default sans-serif
- A tutorial's `sns.set_style("whitegrid")` before a pairplot is omitted rather than copied through
- The rule covers every figure-level helper (*`sns.pairplot`, `sns.catplot`, `sns.relplot`, `sns.displot`*) as well as the axes-level calls

## Chart Helpers

The helpers in the shared module sit beside the rcParams block, remove the repetition that setting titles in serif and body text in sans-serif would otherwise force on every chart, and bundle the finalization sequence into one call.

```python
def apply_serif(ax, *, title=None, xlabel=None, ylabel=None):
    """
    Re-styles a chart's title, axis labels, and legend text in the serif font.

    Args:
        ax     : Matplotlib axes whose labels should be re-styled.
        title  : `None` keeps the existing title, `""` clears it, and any
                 other string replaces it. Always re-applied in serif.
        xlabel : Same convention as `title` for the x-axis label.
        ylabel : Same convention as `title` for the y-axis label.
    """
    for setter, getter, val in (
        (ax.set_title,  ax.get_title,  title),
        (ax.set_xlabel, ax.get_xlabel, xlabel),
        (ax.set_ylabel, ax.get_ylabel, ylabel)
    ):
        setter(getter() if val is None else val, fontfamily="serif")

    if (legend := ax.get_legend()) is not None:
        for text in legend.get_texts():
            text.set_fontfamily("serif")
        legend.get_title().set_fontfamily("serif")


def save_chart(fig, path: Path, *, h_pad: float = 1.08):
    """
    Applies `tight_layout` to a figure, writes it to `path`, and closes it.

    Args:
        fig   : Matplotlib figure to lay out and save.
        path  : Destination under `docs/pages/figures/`, whose parent is created on demand.
        h_pad : Vertical row padding passed to `fig.tight_layout`, where
                multi-row subplot grids typically need `2` or higher.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.tight_layout(h_pad=h_pad)
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)
```

| **Every Chart** | **Call** |
|---|---|
| Sets its title, axis labels, and legend text in serif, leaving tick values in sans-serif | *`apply_serif(ax, title=..., ...)`* |
| Ends by laying out, saving under `docs/pages/figures/`, and closing | *`save_chart(fig, Path("docs/pages/figures") / "portland_pass_matchup.png")`* |
| With a multi-row grid, pads the rows | *`save_chart(fig, path, h_pad=2.5)`* |

`bbox_inches="tight"` is what keeps axis labels from being cropped, and closing the figure keeps a builder that draws several charts from holding every one open.

### Figure-Level Seaborn Helpers

A figure-level helper (*`sns.pairplot`, `sns.catplot`, `sns.relplot`, `sns.displot`, `sns.jointplot`*) returns a `PairGrid`, `FacetGrid`, or `JointGrid` rather than a single `Axes`, so `apply_serif` does not reach its legend, which lives at `grid.legend`. Capture the grid, restyle the legend by hand, and save through `grid.figure`, with a one-line `#` comment naming why the pattern differs:

```python
grid = sns.relplot(residuals_df, x="pass_time", y="residual_m", hue="station", kind="line")

for text in grid.legend.get_texts():
    text.set_fontfamily("serif")
grid.legend.get_title().set_fontfamily("serif")

save_chart(grid.figure, Path("docs/pages/figures") / "residuals_by_station.png")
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
| Where do the gauges and the swath sit on the coast? | A map, once a mapping dependency lands with its own issue |

A residual histogram per station and a running-estimate line answer the project's own question most often, so reach for those first.

## Figure Size and Layout

- Single-panel charts inherit `(14, 8)` from the rcParams and set nothing
- `figsize` is passed only when the chart needs the room (*a heatmap across twenty stations at `(12, 10)`, a year of six-minute readings on a wide panel*) or a multi-panel grid needs an aspect
- A multi-row grid takes `save_chart(fig, path, h_pad=2.5)` so titles and tick labels do not collide

```python
fig, axes = plt.subplots(2, 2)

for ax, station in zip(axes.flat, stations):
    sns.histplot(residuals_df.loc[residuals_df["station"] == station, "residual_m"], ax=ax, kde=True)
    apply_serif(ax, title=station)

save_chart(fig, Path("docs/pages/figures") / "residual_histograms.png", h_pad=2.5)
```

## Titles, Labels, and Units

| **Element** | **Rule** | **Example** |
|---|---|---|
| Title | Title case, naming what the chart shows in human terms | *"Water Level at Portland Across the August Passes"* rather than *"plot1"* |
| Axis label | The variable and its unit | *"Residual (m)"*, *"Distance From Gauge (m)"* |
| Height axis | The vertical reference in the label, because a reader comparing two figures needs to know both sit on one surface | *"Water Level (m, NAVD88)"* |
| Font | Serif, through `apply_serif` rather than direct `ax.set_*` calls, passing only `title` when the seaborn default label is right | |

## Color and Palette

| **Quantity** | **Palette** |
|---|---|
| *An unordered category, such as a station* | The project's categorical cycle |
| *An ordered or numeric quantity, such as a height or a distance* | A sequential palette (*`mako`, `viridis`*) |
| *A value with a meaningful zero, such as a residual or a SWOT-minus-gauge difference* | A diverging palette (*`coolwarm`, `RdBu`*) with `center=0` and symmetric `vmin` and `vmax` |

Every heatmap calls `ax.grid(False)` after `apply_serif`, since the theme's `axes.grid` otherwise draws dotted gridlines through the cells.

## Annotations and Reference Lines

| **Add** | **Example** |
|---|---|
| A reference line where it anchors the eye on a meaningful threshold | *`ax.axhline(0, color="gray", linestyle="--", linewidth=1)` on a residual plot, `ax.axvline(pass_instant, color=PALETTE["cashmere"], linewidth=1)` on a water level series* |
| An annotation on a point that is the substance of the chart | *The surveyed elevation on a running-estimate plot, the pass a quality flag rejected, the estuary gauge whose residual runs largest* |

Never annotate every point, because an annotation on every point leaves no point standing out.

## Embedding on the Site

Each figure is committed under `docs/pages/figures/` at a name that starts with its subject (*`portland_pass_matchup.png`, `residuals_by_station.png`*), and a page embeds it with the HTML form so the width can be set:

```markdown
<img src="figures/portland_pass_matchup.png" width=600>
```

The interpretation paragraph under the embed follows `writing-style.md` → Results Prose, and the task or subcommand that regenerates the figure is named in the sentence before it, so a reader goes from the picture to the command in one line.

## Common Mistakes to Avoid

| **Mistake** | **Instead** |
|---|---|
| Plotting before checking shapes, so a scatter of every pixel in a granule is unreadable | *Subset to the pixels near the gauge first* |
| Too many subplots in one figure | *Six panels is the cap, so twenty stations take a boxplot by station rather than twenty histograms* |
| Letting matplotlib pick histogram bins, whose default of 10 hides bimodality or skew | *`bins=30` or `bins="auto"`* |
| Mixing vertical references on one axis | *The geodesy stage runs before the figure builder does* |
| A heatmap without annotation | *`annot=True` when the matrix is small enough* |
| `plt.savefig` after `plt.show`, which clears the figure under some backends | *A builder saves and never shows* |
| Skipping the interpretation | *The paragraph under the chart is the other half of the answer* |
