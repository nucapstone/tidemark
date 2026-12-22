"""
Pins `Coastline` and `Segments`, covering the lines a fetch keeps of the
archive osmdata serves, the day it records beside them, the request it
writes and the download it skips once the cut is held or a refresh reads
the same day off the archive's README, beside the distance each position
measures to the cut, its sign on either side of a line, at a corner, and
around an island, its agreement with a distance read off densely spaced
points of every line, and the pieces a long segment is split into.
"""

from common.coast    import SHORE, WEST, archived, ranged
from common.services import Answering, reply
from datetime        import date
from io              import BytesIO
from numpy           import arcsin, array, concatenate, cos, degrees, full_like, linspace, radians, sin, zeros
from numpy.random    import default_rng
from polars          import DataFrame
from pyproj          import Geod
from pytest          import approx, mark, param, raises
from requests        import HTTPError, Response
from zipfile         import ZipFile

from tidemark.analysis.geodesy.coast   import Coastline, Segments
from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.sources.services.schemas import Fetched
from tidemark.sources.swot.frames      import SampleSchema
from tidemark.sources.swot.schemas     import Reach

pytestmark = mark.usefixtures("shelved")
# `CORNER` and `SIDE` place a corner west of Bar Harbor and the length in
# degrees of each line meeting there, and `NEWER` is the archive of `SHORE` a
# day after the one `archived` states by default.
CORNER = (WEST, 44.4)
NEWER  = archived(SHORE, stated="2026-11-01T00:00:00Z")
SIDE   = 0.05


def cornered(*points: tuple[float, float]) -> Segments:
    """
    Splits the one line through `points` into the pieces each distance is
    measured to, inside the box `Coastline.over` builds.
    """
    return Segments.from_lines(
        Coastline.over().box,
        DataFrame(
            {
                "latitude"  : [point[1] for point in points],
                "line"      : [0] * len(points),
                "longitude" : [point[0] for point in points]
            }
        )
    )


def test_a_cut_of_another_box_is_not_taken(shore: Coastline):
    """
    Asserts that a directory holding a cut of the same address and box is
    taken whatever day its data were taken on, and one cut to another box,
    as a wider reach draws, is not.
    """
    wider = Coastline.over(config=PipelineConfig(unsmoothed_reach_m=60_000))

    assert Coastline.over().takes(shore.directory)
    assert not wider.takes(shore.directory)


@mark.usefixtures("data")
def test_a_fetch_writes_the_cut_beside_the_request_that_filled_it(answering: Answering):
    """
    Asserts that a fetch requests the archive's address once, writes the cut
    under `data/coast/` as `coastline.parquet` beside the request recording
    the day of the data, and keeps nothing of the archive.
    """
    coastline = Coastline.over()
    answering(Fetched, reply(content=archived(SHORE)))

    assert coastline.fetch()
    assert [call["url"] for call in answering.calls(Fetched)] == [coastline.address]
    assert sorted(path.name for path in coastline.directory.iterdir()) == [
        "coastline.parquet", "manifest.json"
    ]
    assert coastline.read().height == 2
    assert Coastline.recorded(coastline.directory).published == date(2026, 10, 31)


@mark.usefixtures("data")
def test_fetching_again_keeps_the_cut_without_a_request(answering: Answering):
    """
    Asserts that a second fetch of the same request keeps the cut the first
    wrote without a request, whatever day its data were taken on.
    """
    coastline = Coastline.over()
    answering(Fetched, reply(content=archived(SHORE)))
    coastline.fetch()

    assert not coastline.fetch()
    assert len(answering.calls(Fetched)) == 1


@mark.parametrize(
    ("answers", "downloaded", "published"),
    [
        param([ranged(archived(SHORE))], False, date(2026, 10, 31), id="unchanged"),
        param(
            [ranged(NEWER), reply(content=NEWER)],
            True,
            date(2026, 11, 1),
            id = "newer"
        ),
        param(
            [ranged(NEWER, len(NEWER) // 2), ranged(NEWER), reply(content=NEWER)],
            True,
            date(2026, 11, 1),
            id = "readme before the end"
        ),
        param(
            [reply(content=NEWER), reply(content=NEWER)],
            True,
            date(2026, 11, 1),
            id = "ranges ignored"
        )
    ]
)
@mark.usefixtures("data")
def test_a_refresh_downloads_only_where_the_readme_states_another_day(
    answering  : Answering,
    answers    : list[Response],
    downloaded : bool,
    published  : date
):
    """
    Asserts that a fetch under `refresh` reads the day the archive's README
    states through range requests, a second one where the README lies before
    the end the first reads, and keeps the cut where that day matches the
    day the cut records, downloading the archive where the day is newer or
    where the server answers with the whole archive rather than the range.
    """
    coastline = Coastline.over()
    answering(Fetched, reply(content=archived(SHORE)), *answers)
    coastline.fetch()

    assert coastline.fetch(refresh=True) is downloaded
    assert len(answering.calls(Fetched)) == 1 + len(answers)
    assert Coastline.recorded(coastline.directory).published == published


@mark.usefixtures("data")
def test_a_refused_fetch_writes_no_cut(answering: Answering):
    """
    Asserts that a fetch osmdata refuses raises `HTTPError` before the
    directory is readied, so a later fetch downloads the archive again.
    """
    coastline = Coastline.over()
    answering(Fetched, reply(reason="Not Found", status_code=404))

    with raises(HTTPError):
        coastline.fetch()

    assert not coastline.directory.exists()


def test_a_long_segment_splits_into_pieces_no_longer_than_the_longest():
    """
    Asserts that a segment about 1.1 km long splits into 12 pieces, so no
    point of a piece lies more than half of 100 m from its midpoint.
    """
    segments = cornered((WEST, 44.4), (WEST, 44.41))

    assert len(segments.starts) == 12
    assert segments.half * Reach.RADIUS <= Segments.LONGEST / 2


def test_a_position_past_the_end_of_a_line_measures_to_its_end(shore: Coastline):
    """
    Asserts that a position north of where the shore ends measures its
    distance to that end rather than to the meridian beyond it.
    """
    (distance,) = shore.segments.distances(array([45.01]), array([WEST]))

    assert abs(distance) == approx(
        Reach.RADIUS * Position(45.01, WEST).separation(Position(45.0, WEST))
    )


@mark.usefixtures("data")
def test_reading_a_missing_cut_names_the_task_that_fetches_it():
    """
    Asserts that reading the cut where `data/coast/` holds none raises
    `FileNotFoundError` naming `mise run data:fetch:coast`.
    """
    with raises(FileNotFoundError, match="mise run data:fetch:coast"):
        Coastline.over().read()


@mark.parametrize(
    ("east", "sign"),
    [param(0.02, 1, id="at sea"), param(-0.02, -1, id="on land")]
)
def test_a_position_beside_a_straight_shore_measures_its_cross_track_distance(
    east  : float,
    shore : Coastline,
    sign  : int
):
    """
    Asserts that a position beside the straight shore `coasted` draws, at
    a latitude the shore spans, measures the distance to the great circle
    of that meridian, `R arcsin(cos φ sin Δλ)`, positive at sea to the east
    and negative on land to the west, and that `measured` adds it as the
    `coastline_distance` column.
    """
    latitude = 44.5
    expected = Reach.RADIUS * arcsin(cos(radians(latitude)) * sin(radians(abs(east))))
    samples  = shore.measured(
        DataFrame({"latitude": [latitude], "longitude": [WEST + east]})
    )

    assert samples["coastline_distance"].item() == approx(sign * expected, abs=1e-3)


def test_an_island_drawn_clockwise_holds_land_inside_it():
    """
    Asserts that a position inside a square island drawn clockwise, as
    osmdata draws the rings of its land, measures negative and one outside
    it positive.
    """
    west, south = CORNER
    island      = cornered(
        (west, south),
        (west, south + SIDE),
        (west + SIDE, south + SIDE),
        (west + SIDE, south),
        (west, south)
    )
    inside, outside = island.distances(
        array([south + SIDE / 2, south - SIDE]),
        array([west + SIDE / 2, west + SIDE / 2])
    )

    assert inside < 0 < outside


def test_each_distance_is_rounded_to_the_millimeter(shore: Coastline):
    """
    Asserts that `measured` gives each position beside the straight shore
    its distance rounded to a whole number of millimeters, within half a
    millimeter of the distance `Segments` measures.
    """
    longitude = WEST + linspace(-0.05, 0.05, 41)
    latitude  = full_like(longitude, 44.5)
    measured  = shore.measured(
        DataFrame({"latitude": latitude, "longitude": longitude})
    )["coastline_distance"].to_numpy()
    unrounded = shore.segments.distances(latitude, longitude)

    assert measured.round(3).tolist() == measured.tolist()
    assert measured == approx(unrounded, abs=5e-4)
    assert measured.tolist() != unrounded.tolist()


@mark.parametrize(
    ("east", "inland"),
    [param(2.5e-9, False, id="at sea"), param(-2.5e-9, True, id="on land")]
)
def test_a_distance_rounded_to_zero_keeps_its_side_of_the_shore(
    east   : float,
    inland : bool,
    shore  : Coastline
):
    """
    Asserts that a position a fifth of a millimeter beside the
    straight shore measures a distance that rounds to zero, which
    `SampleSchema.landward` still places on the side of the shore the
    position lies on.
    """
    samples = shore.measured(
        DataFrame({"latitude": [44.5], "longitude": [WEST + east]})
    )

    assert samples["coastline_distance"].item() == 0
    assert samples.select(SampleSchema.landward("coastline_distance")).item() is inland


@mark.parametrize(
    ("points", "sign"),
    [
        param(
            ((CORNER[0], CORNER[1] + SIDE), CORNER, (CORNER[0] + SIDE, CORNER[1])),
            -1,
            id = "inside the land's corner"
        ),
        param(
            ((CORNER[0] + SIDE, CORNER[1]), CORNER, (CORNER[0], CORNER[1] + SIDE)),
            1,
            id = "inside the sea's corner"
        )
    ]
)
def test_a_position_nearest_a_corner_takes_the_side_both_lines_give_it(
    points : tuple[tuple[float, float], ...],
    sign   : int
):
    """
    Asserts that a position southwest of a corner, nearest the point both
    lines meet at, lies on land where the coast runs south then east, so the
    land lies to the west of the one and the south of the other, and at sea
    where the coast runs the other way round.
    """
    (distance,) = cornered(*points).distances(
        array([CORNER[1] - 0.001]),
        array([CORNER[0] - 0.001])
    )

    assert distance * sign > 0


@mark.parametrize(
    ("length", "along", "offshore", "expected"),
    [
        param(5.0, 1.0, 0.999530, 1.000, id="one-meter cutoff"),
        param(8.0, 0.063, 93.256540, 93.257, id="near the corner"),
        param(8.0, 0.123, 262.824477, 262.824, id="farther offshore")
    ]
)
def test_a_short_shore_keeps_the_seaward_distance_to_the_millimeter(
    length   : float,
    along    : float,
    offshore : float,
    expected : float
):
    """
    Pins the signed distance, to the millimeter, of a point due east of a
    short shoreline running south, `along` meters past the corner, where
    the preceding line gives the opposite sign and the corner can be only
    micrometers farther away.
    """
    west, north = CORNER
    shore       = cornered(
        (west - 0.0001, north - 0.0001),
        CORNER,
        (west, north - degrees(length / Reach.RADIUS))
    )
    foot = Position(array([north - degrees(along / Reach.RADIUS)]), array([west]))
    (distance,) = shore.distances(*foot.across(offshore / Reach.RADIUS, array([0.0])))

    assert distance.round(Coastline.DECIMALS) == expected


def test_every_distance_matches_the_nearest_of_densely_spaced_points():
    """
    Asserts that the distance each of many random positions measures to a
    zigzag shore of segments up to 2 km long matches, within a meter and
    never more than a millimeter above it, the nearest of points spaced
    about a meter apart along every segment on the same sphere, which
    `pyproj` places on its great circles.
    """
    rng    = default_rng(0)
    zigzag = [(WEST + 0.01 * (k % 2), 44.3 + 0.015 * k) for k in range(10)]
    sphere = Geod(a=Reach.RADIUS, b=Reach.RADIUS)
    dense  = concatenate(
        [
            array([start, *sphere.npts(*start, *end, 2000), end])
            for start, end in zip(zigzag, zigzag[1:])
        ]
    )
    latitude  = rng.uniform(44.25, 44.5, 200)
    longitude = rng.uniform(WEST - 0.05, WEST + 0.06, 200)
    measured  = abs(cornered(*zigzag).distances(latitude, longitude))
    nearest   = array(
        [
            sphere.inv(
                [lon] * len(dense),
                [lat] * len(dense),
                dense[:, 0],
                dense[:, 1]
            )[2].min()
            for lat, lon in zip(latitude, longitude)
        ]
    )

    assert (nearest - measured).max() < 1.0
    assert (nearest - measured).min() > -1e-3


def test_no_position_measures_no_distance():
    """
    Asserts that measuring no position returns no distance.
    """
    assert cornered(*SHORE).distances(zeros(0), zeros(0)).tolist() == []


def test_the_box_holds_twice_the_wider_reach_around_every_gauge():
    """
    Asserts that the box is the one `Reach` draws around every gauge within
    twice the wider of the two grids' reaches.
    """
    config = PipelineConfig(reach_m=30_000, unsmoothed_reach_m=40_000)

    assert Coastline.over(config=config).box == Reach.around(80_000).box


def test_the_cut_keeps_each_line_crossing_the_box_and_the_day_of_its_data():
    """
    Asserts that cutting an archive keeps every point of each line crossing
    the box, in the order the line runs, numbering the lines kept from zero,
    leaves out a line far outside the box, and records the day the README
    states as the day of the OpenStreetMap data.
    """
    with ZipFile(
        BytesIO(
            archived([(10.0, 50.0), (10.1, 50.0)], SHORE, stated="2026-09-30T00:00:00Z")
        )
    ) as archive:
        held, lines = Coastline.over().cut(archive)

    assert held.published == date(2026, 9, 30)
    assert lines.rows() == [(0, 45.0, WEST), (0, 44.0, WEST)]
