"""
Declares the sweep of the height's settings and the tables scoring it as
steps of the analysis graph, which `tidemark run` computes only where a run
names them, since the sweep reduces every pass at the scored gauges under
each setting `grid.toml` writes down. The `sweep` step reduces them, and the
`scores`, `spread_scores`, and `chosen` steps split out of it each setting's
score at each anchor held out, its spread at each gauge scored apart, and
the setting chosen for each anchor on the others, and the `pick` step picks
the setting a sweep keeps as the default. The `grouped` step sets each
anchor's setting chosen within its group beside the network's, the `radii`
step the smallest radius each gauge scored apart takes, the `transfers` step
the best setting under each transfer at each radius, and the `learning` step
the learning curves of the picked setting.
"""

from tidemark.analysis.geodesy.geoid    import GeoidGrid
from tidemark.analysis.matchup.frames   import PairFrame
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.analysis.pipeline.graph   import checked
from tidemark.analysis.pipeline.schemas import Operation, Process
from tidemark.analysis.scores.curves    import Curves
from tidemark.analysis.scores.frames    import ChosenFrame, GroupFrame, LearningFrame, PickFrame, RadiusFrame
from tidemark.analysis.scores.frames    import ScoreFrame, SpreadScoreFrame, TransferFrame
from tidemark.analysis.scores.grids     import Grid
from tidemark.analysis.scores.heldout   import HeldOut
from tidemark.analysis.scores.picks     import Pick
from tidemark.analysis.scores.sweeps    import KEYS, NEAREST, Sweep
from tidemark.analysis.tides.fits       import Tide
from tidemark.analysis.tides.heads      import Waters
from tidemark.sources.gauges.frames     import StationFrame
from tidemark.sources.gauges.nowcasts   import GomofsNowcasts
from tidemark.sources.gauges.series     import GaugeSeries
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.frames       import PassHeightFrame
from tidemark.sources.swot.heights      import Gathered
from tidemark.sources.swot.samples      import Samples


@Process(
    named   = True,
    summary = (
        "Works out one SWOT water height per pass at each scored gauge under every "
        "setting the sweep's grid writes down, and its residual against the gauge's "
        "level. A run computes it only where it names it, since it takes about an "
        "hour."
    ),
    operations = (
        Operation(
            does = (
                "Gather the pixels within the widest radius of each anchor and each "
                "gauge scored by its spread, once, and move each onto NAVD 88"
            ),
            runs     = (Sweep.read, Grid.shipped, Grid.settings),
            settings = ("scored_anchors", "spread_gauges")
        ),
        Operation(
            does = (
                "Fit the tide to each gauge's own readings for the FES2022 transfer, "
                "and read GoMOFS's water level at each pixel and at the gauge where "
                "GoMOFS reaches it"
            ),
            runs = (
                Waters.gauged, Waters.watered, Waters.reaches,
                Waters.refused, Waters.tide, Tide.tidal
            ),
            settings = ("max_cell_distance_m",)
        ),
        Operation(
            does = (
                "For each setting but its clip and its reduction, keep the pixels the "
                "heights step would keep, and stack every pass the default run pairs"
            ),
            runs = (Samples.gathered, Samples.chosen, Gathered.stacked)
        ),
        Operation(
            does = (
                "Clip and reduce every pass of the stack at once under each clip and "
                f"reduction, interpolating linearly across the {NEAREST} pixels "
                "nearest the gauge, and subtract the level the default run pairs "
                "it with, or under a transfer the gauge's own level plus the "
                "median water the transfer sets over the pass's pixels less the "
                "water it sets at the gauge"
            ),
            runs = (
                Gathered.clipped, Gathered.nearest, Gathered.center,
                Sweep.leveled, Sweep.level
            )
        )
    )
)
def sweep(
    config   : PipelineConfig,
    geoid    : Snapshot[GeoidGrid],
    gomofs   : list[Snapshot[GomofsNowcasts]],
    heights  : PassHeightFrame,
    pairs    : PairFrame,
    samples  : Snapshot[Samples],
    series   : list[Snapshot[GaugeSeries]],
    stations : StationFrame
) -> HeldOut:
    """
    Reduces each pass the default run pairs at each gauge `scored_anchors`
    and `spread_gauges` name under every setting the shipped grid yields,
    one gauge at a time, as `Sweep.scored` sets out, beside the settings
    that score them.

    Args:
        config: The settings each setting lays its values over.
        geoid: The snapshot of the GEOID18 grid.
        gomofs: The snapshot of GoMOFS's water level around each gauge
                `PipelineConfig.nowcasted` names.
        heights: The height each pass gives at each gauge, carrying its land
                 motion and its instant.
        pairs: Each pass paired with its gauge's level.
        samples: The snapshot of the samples table.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds.
    """
    return Sweep.scored(
        config,
        geoid.record,
        Grid.shipped(),
        heights,
        frozendict((each.record.station, each.record) for each in gomofs),
        pairs,
        samples,
        frozendict((each.record.station, each.record) for each in series),
        stations
    )


@Process(
    summary = (
        "Stores how far SWOT departs from the network offset at each anchor held out "
        "under each setting, and across every anchor at once."
    ),
    operations = (
        Operation(
            does = (
                "Resample each anchor's tracks whole, and every anchor's at once, for "
                "the standard error of each root-mean-square departure"
            ),
            runs     = (HeldOut.errors, HeldOut.resampled),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def scores(sweep: HeldOut) -> ScoreFrame:
    """
    Scores each setting at each anchor held out, and across every anchor at
    once, as `HeldOut.scores` sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return sweep.scores


@Process(
    summary = (
        "Stores the spread of the residuals at each gauge scored apart under each "
        "setting, beside its datum."
    ),
    operations = (
        Operation(
            does = (
                "Resample each gauge's tracks whole for the standard error of each "
                "spread"
            ),
            runs     = (HeldOut.errors, HeldOut.resampled),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def spread_scores(sweep: HeldOut) -> SpreadScoreFrame:
    """
    Scores each setting at each gauge `spread_gauges` names by the spread of
    its residuals, as `HeldOut.spreads` sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return sweep.spreads


@Process(
    summary = (
        "Stores the setting chosen for each anchor on the other anchors alone, and "
        "the score it takes at the anchor held out."
    )
)
@checked
def chosen(sweep: HeldOut) -> ChosenFrame:
    """
    Chooses a setting for each anchor on the others, as `HeldOut.chosen`
    sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return sweep.chosen


@Process(
    summary = (
        "Picks the setting the sweep keeps as the default, the cheapest whose network "
        "score sits within one standard error of the best and that leaves no scored "
        "gauge's score or datum worse than the current default's beyond its own "
        "standard error."
    ),
    operations = (
        Operation(
            does = (
                "Take the least network score plus its standard error as the "
                "margin, and keep the cheapest setting within it that leaves every "
                "scored gauge no worse"
            ),
            runs     = (Pick.chosen, Pick.harmless, HeldOut.error),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def pick(sweep: HeldOut) -> PickFrame:
    """
    Picks the setting the shipped grid yields that a sweep keeps as the
    default, one row per choice, as `Pick` sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return Pick(grid=Grid.shipped(), held=sweep).frame


@Process(
    summary = (
        "Stores the setting chosen for each gauge within its group, the open-coast "
        "anchors or the tidal-river gauges, beside the network's, each scored at the "
        "site held out."
    ),
    operations = (
        Operation(
            does = (
                "Choose a setting for each open-coast anchor on the others by their "
                "departures, and on every other anchor, and score each at the anchor "
                "held out"
            ),
            runs     = (HeldOut.chose,),
            settings = ("open_anchors", "scored_anchors")
        ),
        Operation(
            does = (
                "Choose a setting for each tidal-river site on the other sites by "
                "their spread, beside the setting of least network score, and score "
                "each by the spread at the site held out"
            ),
            runs     = (HeldOut.grouped,),
            settings = ("spread_gauges",)
        )
    )
)
@checked
def grouped(sweep: HeldOut) -> GroupFrame:
    """
    Chooses a setting for each gauge within its group beside the network's,
    as `HeldOut.grouped` sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return sweep.grouped


@Process(
    summary = (
        "Draws the network's datum error under the picked setting against the passes "
        "and against the days of record each anchor holds, and where each curve stays "
        "within one standard error of its value on the full record."
    ),
    operations = (
        Operation(
            does = (
                "Take each anchor's passes in the order of their instants, score "
                "the network's datum over each count of passes and of days, and "
                "bootstrap its standard error on the full record"
            ),
            runs     = (Curves.frame, Curves.margin),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def learning(
    heights : PassHeightFrame,
    pick    : PickFrame,
    sweep   : HeldOut
) -> LearningFrame:
    """
    Draws both learning curves of the setting `pick` names, as `Curves`
    sets out.

    Args:
        heights: The height each pass gives at each gauge, carrying its
                 instant.
        pick: The setting a sweep picks as the default.
        sweep: The residuals of every setting at every scored gauge.
    """
    return Curves(
        held     = sweep,
        instants = heights.select(*KEYS, "time"),
        setting  = pick["setting"][0]
    ).frame


@Process(
    summary = (
        "Stores the setting of least network score under each transfer at each "
        "radius the sweep's grid reads beside it."
    ),
    operations = (
        Operation(
            does = (
                "Read each setting's radius and transfer off the grid, and keep the "
                "least network score under each transfer at each radius"
            ),
            runs = (Pick.laid, Grid.transfer, Pick.transfers)
        ),
    )
)
@checked
def transfers(sweep: HeldOut) -> TransferFrame:
    """
    Finds the best setting under each transfer at each radius, as
    `Pick.transfers` sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return Pick(grid=Grid.shipped(), held=sweep).transfers


@Process(
    summary = (
        "Finds the smallest radius at each gauge scored apart whose spread sits within "
        "one standard error of the least spread there."
    )
)
@checked
def radii(sweep: HeldOut) -> RadiusFrame:
    """
    Finds the smallest radius at each gauge `spread_gauges` names on its
    own, as `Pick.radii` sets out.

    Args:
        sweep: The residuals of every setting at every scored gauge.
    """
    return Pick(grid=Grid.shipped(), held=sweep).radii
