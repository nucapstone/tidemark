"""
Pins `Example`, covering which pass it draws out of the store at each gauge
and which of its samples, and what the document the site reads of each pass
holds.
"""

from common.granules import STARTED
from common.samples  import kept, sample
from pytest          import approx, mark

from tidemark.analysis.pipeline.config import Level, PipelineConfig
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.swot.example     import Example
from tidemark.sources.swot.frames      import ExampleSchema

pytestmark = mark.usefixtures("shelved")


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
def test_the_example_keeps_the_samples_of_the_pass_within_reach_of_its_gauge():
    """
    Asserts that the example keeps each sample of the pass giving a height
    within 10 km of the gauge, in the order they were measured, with its
    height rebuilt and its quality band named, and leaves out a pass too
    thin to give a height, a sample past the reach, a sample with no height,
    and a sample in a band the default settings do not admit.
    """
    kept(
        Level.L2,
        [
            *passed(-24.0, 214),
            fetched(quality="suspect", seconds=-1.0),
            fetched(meters=12_000.0, seconds=9.0),
            fetched(seconds=2.5) | {"ssh_karin": None, "ssh_karin_2": None},
            *passed(-24.0, 215, count=PipelineConfig().min_samples - 1)
        ]
    )
    drawn = Example.drawn().samples

    assert drawn.columns == ExampleSchema.columns()
    assert drawn["quality"].to_list() == ["good"] * 5
    assert drawn["height_ellipsoid"].to_list() == approx([-24.0] * 5)
    assert drawn["distance"].to_list() == approx([1000.0] * 5, abs=1)
    assert set(drawn["pass_number"]) == {214}
    assert (
        drawn.select("station", "cycle_number")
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
def test_the_example_keeps_the_pass_nearest_the_median_of_the_gauges_heights(
    posed  : list[list[dict[str, object]]],
    chosen : int
):
    """
    Asserts that the example keeps at each gauge the pass whose height
    stands nearest the median of the heights its passes give, and of two
    passes standing equally near, the one with more usable samples.
    """
    kept(Level.L2, [one for samples in posed for one in samples])

    assert set(Example.drawn().samples["pass_number"]) == {chosen}


@mark.parametrize(
    ("pinned", "drawn", "count"),
    [
        (False, (29, 215), 5),
        (True, (11, 520), PipelineConfig().min_samples - 1)
    ],
    ids = ["gauge", "talk"]
)
@mark.usefixtures("data")
def test_the_example_keeps_the_talks_pass_beside_the_median_and_the_document_reads_each(
    catalog : Catalog,
    pinned  : bool,
    drawn   : tuple[int, int],
    count   : int
):
    """
    Asserts that the example keeps the pass `Example.TALK` names beside the
    pass nearest the median at its gauge, though it holds too few samples to
    give a height and lies far off that median, and that the document reads
    the pinned pass alone where asked and the median pass alone otherwise,
    each sample's distance to the coast the OpenStreetMap coastline's rather
    than the Level 2 file's.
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
    example  = Example.drawn()
    document = example.document(catalog, Example.STATION, pinned=pinned)

    assert set(
        example.samples.select("cycle_number", "pass_number").rows()
    ) == {(11, 520), (29, 215)}
    assert (document["cycle"], document["number"]) == drawn
    assert document["samples"]["coast"] == [4000.0] * count


@mark.usefixtures("data")
def test_the_example_of_a_store_holding_nothing_holds_no_sample():
    """
    Asserts that the example of a clone that fetched no pass holds no
    sample, which `docs:render` reads as nothing to draw.
    """
    assert Example.drawn().samples.is_empty()


@mark.usefixtures("data")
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
