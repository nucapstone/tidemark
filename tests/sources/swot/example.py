"""
Pins `Example`, covering which pass a copy keeps at each gauge and which of
its samples, what the document the site reads of each pass holds, and how
the shipped example compares against a copy.
"""

from collections.abc import Callable
from common.granules import STARTED
from common.samples  import kept, sample
from pathlib         import Path
from polars          import DataFrame, LazyFrame, col, int_range, when
from pytest          import approx, mark, param
from unittest.mock   import patch

from tidemark.analysis.pipeline.config import Level, PipelineConfig
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.swot.example     import Example
from tidemark.sources.swot.frames      import ExampleSchema


def fetched(
    cross_track_distance : float = 57_900.0,
    **posed              : object
) -> dict[str, object]:
    """
    Poses one Level 2 sample of a pass over Bar Harbor, 1 km north of the
    gauge and `cross_track_distance` meters right of the track, posed with
    `posed`.
    """
    return sample(
        **{"height": -24.0, "level": Level.L2} | posed
    ) | {"cross_track_distance": cross_track_distance}


def passed(height: float, pass_number: int, count: int = 5) -> list[dict[str, object]]:
    """
    Poses `count` Level 2 samples of the pass numbered `pass_number` over
    Bar Harbor, each at `height` meters above the ellipsoid.
    """
    return [
        fetched(height=height, pass_number=pass_number, seconds=float(second))
        for second in range(count)
    ]


@mark.usefixtures("data")
def test_a_copy_keeps_the_samples_of_the_pass_within_reach_of_its_gauge():
    """
    Asserts that a copy keeps each sample of the pass giving a height within
    10 km of the gauge, in the order they were measured, with its height
    rebuilt and its quality band named, and leaves out a pass too thin to
    give a height and a sample past the reach.
    """
    kept(
        Level.L2,
        [
            *passed(-24.0, 214),
            fetched(quality="suspect", seconds=-1.0),
            fetched(meters=12_000.0, seconds=9.0),
            *passed(-24.0, 215, count=PipelineConfig().min_samples - 1)
        ]
    )
    copied = Example.computed().samples

    assert copied.columns == ExampleSchema.columns()
    assert copied["quality"].to_list() == ["suspect"] + ["good"] * 5
    assert copied["height_ellipsoid"].to_list() == approx([-24.0] * 6)
    assert copied["distance"].to_list() == approx([1000.0] * 6, abs=1)
    assert set(copied["pass_number"]) == {214}
    assert (
        copied.select("station", "cycle_number")
              .unique()
              .rows()
    ) == [(Example.STATION, 29)]


@mark.parametrize(
    ("posed", "chosen"),
    [
        ([passed(-24.0, 214), passed(-20.0, 215), passed(-10.0, 216)], 215),
        ([passed(-24.0, 214), passed(-20.0, 215, count=6)], 215),
        ([passed(-24.0, 214, count=6), passed(-20.0, 215)], 214)
    ],
    ids = ["median", "more usable", "fewer usable"]
)
@mark.usefixtures("data")
def test_a_copy_keeps_the_pass_nearest_the_median_of_the_gauges_heights(
    posed  : list[list[dict[str, object]]],
    chosen : int
):
    """
    Asserts that a copy keeps at each gauge the pass whose height stands
    nearest the median of the heights its passes give, and of two passes
    standing equally near, the one with more usable samples.
    """
    kept(Level.L2, [one for samples in posed for one in samples])

    assert set(Example.computed().samples["pass_number"]) == {chosen}


@mark.parametrize(
    ("pinned", "drawn", "count"),
    [
        (False, (29, 215), 5),
        (True, (11, 520), PipelineConfig().min_samples - 1)
    ],
    ids = ["gauge", "talk"]
)
@mark.usefixtures("data", "excerpted")
def test_a_copy_keeps_the_talks_pass_beside_the_median_and_the_document_reads_each(
    catalog : Catalog,
    pinned  : bool,
    drawn   : tuple[int, int],
    count   : int
):
    """
    Asserts that a copy keeps the pass `Example.TALK` names beside the pass
    nearest the median at its gauge, though it holds too few samples to give
    a height and lies far off that median, and that the document reads the
    pinned pass alone where asked and the median pass alone otherwise, each
    sample's distance to the coast the OpenStreetMap coastline's rather than
    the Level 2 file's.
    """
    kept(
        Level.L2,
        [
            one | {"coastline_distance": 4000.0, "distance_to_coast": 9000.0}
            for one in [
                *passed(-24.0, 214),
                *passed(-20.0, 215),
                *passed(-10.0, 216),
                *(
                    fetched(
                        cycle_number = 11,
                        height       = -40.0,
                        pass_number  = 520,
                        seconds      = float(second)
                    )
                    for second in range(PipelineConfig().min_samples - 1)
                )
            ]
        ]
    )
    Example.computed().write()
    document = Example.drawn().document(catalog, Example.STATION, pinned=pinned)

    assert set(
        (
            Example.shipped()
                   .samples.select("cycle_number", "pass_number")
                   .unique()
                   .rows()
        )
    ) == {(11, 520), (29, 215)}
    assert (document["cycle"], document["number"]) == drawn
    assert document["samples"]["coast"] == [4000.0] * count


@mark.usefixtures("data")
def test_a_copy_of_a_fetch_that_kept_nothing_holds_no_sample():
    """
    Asserts that a copy over a clone that fetched no pass holds no sample,
    which the command reads as nothing to copy.
    """
    assert Example.computed().samples.is_empty()


@mark.usefixtures("data", "excerpted")
def test_the_document_places_each_kept_sample_and_fits_the_grid(catalog: Catalog):
    """
    Asserts that the document of the example as `drawn` reads it keeps each
    sample carrying a height in a band the default settings admit and over
    no land, places it east and north of the gauge, numbers its line from
    the first among every line the band admits, land's included, fits the
    grid to those places, and carries the default of each setting.
    """
    kept(
        Level.L2,
        [
            fetched(
                azimuth              = azimuth,
                cross_track_distance = across,
                meters               = 1000.0,
                seconds              = line
            )
            for line, (azimuth, across) in enumerate(
                [
                    (0.0, 50_000.0),
                    (90.0, 51_000.0),
                    (180.0, 52_000.0),
                    (270.0, 53_000.0),
                    (0.0, 54_000.0)
                ]
            )
        ]
        + [fetched(quality="bad", seconds=9.0), fetched(seconds=1.5, surface="land")]
    )
    Example.computed().write()
    document = Example.drawn().document(catalog, Example.STATION)
    samples  = document["samples"]

    assert samples["line"] == [0, 1, 3, 4, 5]
    assert "land" not in samples["surface"]
    assert samples["north"] == approx([1000.0, 0.0, -1000.0, 0.0, 1000.0], abs=0.2)
    assert samples["east"] == approx([0.0, 1000.0, 0.0, -1000.0, 0.0], abs=0.2)
    assert document["defaults"] == {
        "coast"     : PipelineConfig().min_coast_distance_m,
        "fewest"    : PipelineConfig().min_samples,
        "radius"    : PipelineConfig().radius_m,
        "reduction" : PipelineConfig().reduction,
        "resamples" : PipelineConfig().resamples,
        "surfaces"  : PipelineConfig().surfaces
    }
    assert (document["gauge"], document["station"], document["day"]) == (
        "Bar Harbor", Example.STATION,
        (
            STARTED.date()
                   .isoformat()
        )
    )


def test_the_drawn_example_scans_only_the_samples_the_widget_places():
    """
    Asserts that the example the page draws holds each shipped sample
    carrying a height in a band the default settings admit and no other,
    read through a scan of the shipped file whose plan filters each row as
    it reads.
    """
    with patch.object(
        LazyFrame,
        "collect",
        autospec    = True,
        side_effect = LazyFrame.collect
    ) as collected:
        drawn = Example.drawn().samples

    shipped = Example.shipped().samples

    assert drawn.equals(
        shipped.filter(
            col("height_ellipsoid").is_not_null(),
            col("quality").is_in(PipelineConfig().quality_flag.admitted)
        )
    )
    assert drawn.height < shipped.height
    assert any(
        "Parquet SCAN" in plan and "SELECTION" in plan
        for plan in (call.args[0].explain() for call in collected.call_args_list)
    )


@mark.parametrize(
    ("copied", "drifts"),
    [
        param(lambda samples: samples, False, id="matching"),
        param(lambda samples: samples.reverse(), False, id="reordered"),
        param(lambda samples: samples.slice(1), True, id="drifted")
    ]
)
def test_the_shipped_example_reports_each_way_a_copy_differs(
    copied : Callable[[DataFrame], DataFrame],
    drifts : bool
):
    """
    Asserts that the shipped example matches itself and a copy holding its
    samples in reverse order, and that a copy holding a sample fewer is
    named as differing.
    """
    shipped = Example.shipped()

    assert bool(shipped.drift(Example(samples=copied(shipped.samples)))) == drifts


def test_the_shipped_example_names_how_many_samples_a_changed_copy_shares():
    """
    Asserts that a copy holding as many samples as the shipped example but
    one height changed is named as sharing all but that one.
    """
    shipped = Example.shipped()
    changed = shipped.samples.with_columns(
        height_ellipsoid = (
            when(int_range(len(shipped.samples)) == 0)
            .then(col("height_ellipsoid") + 0.01)
            .otherwise(col("height_ellipsoid"))
        )
    )
    count = len(shipped.samples)

    assert shipped.drift(Example(samples=changed)) == [
        f"The example holds {count} samples in the package and {count} in a copy "
        f"from the fetch, the two sharing {count - 1}"
    ]


def test_writing_the_example_reads_back_the_same_samples(excerpted: Path):
    """
    Asserts that writing the example and reading it back gives the same
    samples, through the file `destination` names.
    """
    shipped = Example.shipped()
    Example(samples=shipped.samples.head(3)).write()

    assert Example.shipped().samples.equals(shipped.samples.head(3))
    assert (excerpted / "example.parquet").exists()
