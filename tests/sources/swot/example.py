"""
Pins `Example`, covering which samples a copy of the pass keeps, what the
document the site reads holds, and how the shipped example compares against
a copy.
"""

from common.granules import STARTED
from common.samples  import kept, sample
from pathlib         import Path
from polars          import LazyFrame, col, int_range, when
from pytest          import approx, mark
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
    Poses one Level 2 sample of the example's pass, 1 km north of the
    gauge and `cross_track_distance` meters right of the track, posed with
    `posed`.
    """
    return sample(
        **{
            "cycle_number" : Example.CYCLE,
            "height"       : -24.0,
            "level"        : Level.L2,
            "pass_number"  : Example.PASS
        }
        | posed
    ) | {"cross_track_distance": cross_track_distance}


@mark.usefixtures("data")
def test_a_copy_keeps_the_samples_of_the_pass_within_reach_of_its_gauge():
    """
    Asserts that a copy keeps each sample of the example's pass within 10 km
    of the gauge, in the order they were measured, with its height rebuilt
    and its quality band named, and leaves out a sample of another pass and
    one past the reach.
    """
    kept(
        Level.L2,
        [
            fetched(seconds=1.0),
            fetched(quality="suspect", seconds=0.0),
            fetched(pass_number=Example.PASS + 1),
            fetched(meters=12_000.0)
        ]
    )
    copied = Example.computed().samples

    assert copied.columns == ExampleSchema.columns()
    assert copied["quality"].to_list() == ["suspect", "good"]
    assert copied["height_ellipsoid"].to_list() == approx([-24.0, -24.0])
    assert copied["distance"].to_list() == approx([1000.0, 1000.0], abs=1)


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
                    (270.0, 53_000.0)
                ]
            )
        ]
        + [fetched(quality="bad", seconds=9.0), fetched(seconds=1.5, surface="land")]
    )
    Example.computed().write()
    document = Example.drawn().document(catalog)
    samples  = document["samples"]

    assert samples["line"] == [0, 1, 3, 4]
    assert "land" not in samples["surface"]
    assert samples["north"] == approx([1000.0, 0.0, -1000.0, 0.0], abs=0.2)
    assert samples["east"] == approx([0.0, 1000.0, 0.0, -1000.0], abs=0.2)
    assert document["defaults"] == {
        "coast"     : PipelineConfig().min_coast_distance_m,
        "fewest"    : PipelineConfig().min_samples,
        "radius"    : PipelineConfig().radius_m,
        "reduction" : PipelineConfig().reduction,
        "resamples" : PipelineConfig().resamples,
        "surfaces"  : PipelineConfig().surfaces
    }
    assert (document["gauge"], document["day"]) == (
        "Bar Harbor",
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


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
def test_the_shipped_example_reports_each_way_a_copy_differs(dropped: int):
    """
    Asserts that the shipped example matches itself and that a copy holding
    a sample fewer is named as differing.
    """
    shipped = Example.shipped()
    live    = Example(samples=shipped.samples.slice(dropped))

    assert bool(shipped.drift(live)) == bool(dropped)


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
