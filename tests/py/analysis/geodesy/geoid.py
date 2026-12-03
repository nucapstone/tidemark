"""
Pins `GeoidGrid`, covering where its fetch writes the grid, the request
it records beside it, the download it skips once the grid is held, and the
bytes it refuses to keep, beside the geoid height it reads at a position,
how far that height changes across a gauge's reach, the height on NAVD 88 it
gives, and the checks of both against NGS and VDatum.
"""

from common.geodesy  import ground, gtx
from common.services import Answered, Answering
from datetime        import UTC, datetime
from hashlib         import sha256
from numpy           import array, concatenate, pi
from polars          import DataFrame
from polars.testing  import assert_frame_equal
from pyproj          import ProjError
from pytest          import MonkeyPatch, TempPathFactory, approx, fixture, mark, param, raises

from tidemark.analysis.geodesy.exceptions   import Unverified
from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.realizations import FrameChange
from tidemark.analysis.geodesy.schemas      import VdatumConversion
from tidemark.analysis.geodesy.sphere       import Position
from tidemark.analysis.pipeline.config      import PipelineConfig
from tidemark.sources.gauges.catalog        import Catalog
from tidemark.sources.gauges.frames         import KEY
from tidemark.sources.services.schemas      import Fetched
from tidemark.sources.storage.store         import Store
from tidemark.sources.swot.schemas          import Reach


@fixture
def gridded(data: Store) -> GeoidGrid:
    """
    Writes a grid under `data/geoid/` spanning 43 to 44 degrees north and
    71 to 70 degrees west in steps of half a degree, with a geoid height of
    -26 m at every node but the one at 44 degrees north and 70 degrees west,
    which holds -25 m.

    Returns:
        The request naming that grid as its file.
    """
    return gtx(
        heights = [[-26.0] * 3] * 2 + [[-26.0, -26.0, -25.0]],
        south   = 43.0,
        step    = 0.5,
        west    = -71.0
    )


@fixture(scope="module")
def published(tmp_path_factory: TempPathFactory) -> GeoidGrid:
    """
    Downloads the GEOID18 grid PROJ's CDN serves once for the module, into a
    data root of the module's own.

    Returns:
        The request naming that grid, its directory resolved while the
        store pointed at that root.
    """
    root = tmp_path_factory.mktemp("published")
    (root / "data").mkdir()

    with MonkeyPatch.context() as patch:
        patch.setattr(Store, "repository", classmethod(lambda cls: root))
        grid = GeoidGrid()
        grid.fetch()

    return grid


@fixture
def grid() -> GeoidGrid:
    """
    Builds the request for a grid whose digest is that of the bytes the
    stand-in for PROJ's CDN answers with in every case below.
    """
    return GeoidGrid(digest=sha256(b"grid").hexdigest())


@mark.usefixtures("data")
def test_fetch_writes_the_grid_beside_the_request_that_filled_it(
    answering : Answering,
    grid      : GeoidGrid
):
    """
    Asserts that a fetch asks for the grid's address once, writes the
    bytes the CDN answers with under `data/geoid/` in a file named for the
    address, leaves no `.part` file beside it, and records the request as
    the directory's manifest.
    """
    answering(Fetched, Answered(content=b"grid"))

    assert grid.fetch()
    assert [call["url"] for call in answering.calls(Fetched)] == [grid.address]
    assert grid.path.name == "us_noaa_g2018u0.tif"
    assert grid.path.read_bytes() == b"grid"
    assert sorted(path.name for path in grid.directory.iterdir()) == [
        "manifest.json", "us_noaa_g2018u0.tif"
    ]
    assert GeoidGrid.recorded(grid.directory) == grid


@mark.usefixtures("data")
def test_fetching_again_keeps_the_grid_without_a_request(
    answering : Answering,
    grid      : GeoidGrid
):
    """
    Asserts that a second fetch of the same request keeps the grid the
    first one wrote, where the stand-in holds one answer alone, so a second
    request would raise `StopIteration` rather than return.
    """
    answering(Fetched, Answered(content=b"grid"))
    grid.fetch()

    assert not grid.fetch()
    assert grid.path.read_bytes() == b"grid"


@mark.usefixtures("data")
def test_a_refresh_downloads_the_grid_it_holds_again(
    answering : Answering,
    grid      : GeoidGrid
):
    """
    Asserts that a fetch under `refresh` downloads the grid again where
    the directory already holds it under the same request, checking the new
    bytes against the digest before writing them over the grid held.
    """
    answering(Fetched, Answered(content=b"grid"), Answered(content=b"grid"))
    grid.fetch()

    assert grid.fetch(refresh=True)
    assert len(answering.calls(Fetched)) == 2


@mark.usefixtures("data")
def test_fetch_refuses_bytes_whose_digest_differs_and_writes_no_grid(
    answering : Answering,
    grid      : GeoidGrid
):
    """
    Asserts that an answer whose digest differs from the request's raises
    `Unverified` before the directory is readied, leaving no directory, no
    grid, and no `.part` file behind, so a later fetch downloads the grid
    again.
    """
    answering(Fetched, Answered(content=b"altered"))

    with raises(Unverified, match=sha256(b"altered").hexdigest()):
        grid.fetch()

    assert not grid.directory.exists()


def test_a_position_outside_the_grid_raises(gridded: GeoidGrid):
    """
    Asserts that a position the grid does not cover raises `ProjError`
    rather than returning a height read from nowhere.
    """
    with raises(ProjError, match="outside grid"):
        gridded.heights(latitude=array([43.5]), longitude=array([-30.0]))


@mark.parametrize(
    ("latitude", "longitude", "geoid"),
    [
        param(43.5, -70.5, -26.0, id="inside-the-flat-cells"),
        param(44.0, -70.0, -25.0, id="on-the-raised-node"),
        param(43.75, -70.25, -25.75, id="between-the-raised-node-and-its-neighbors")
    ]
)
def test_the_geoid_height_is_read_from_the_grid_at_each_position(
    geoid     : float,
    gridded   : GeoidGrid,
    latitude  : float,
    longitude : float
):
    """
    Asserts that the geoid height at a position is the grid's value there,
    interpolated between its nodes, so a position a quarter of a cell from
    the raised node reads three quarters of the way toward it.
    """
    assert gridded.heights(
        latitude  = array([latitude]),
        longitude = array([longitude])
    ).tolist() == [approx(geoid)]


def test_the_grid_lands_under_the_geoid_directory(data: Store):
    """
    Asserts that the grid's directory is `data/geoid/` beneath the store's
    root, the directory `tidemark clean` empties beside every other fetch.
    """
    assert GeoidGrid().directory == data.root / "geoid"


def test_the_navd88_height_subtracts_the_geoid_height(gridded: GeoidGrid):
    """
    Asserts that a height on the ellipsoid becomes the height on NAVD 88
    by subtracting the geoid height at the row's own position, so a sea
    surface 1.5 m above an ellipsoid lying 26 m above the geoid stands 27.5
    m above it, and a sign turned the other way would give -24.5 m, whereas
    a sample at a second position reads the geoid height there rather than
    the first's.
    """
    heights = DataFrame(
        {
            "height_nad83" : [1.5, -0.25],
            "latitude"     : [43.5, 44.0],
            "longitude"    : [-70.5, -70.0]
        }
    )

    assert_frame_equal(
        gridded.to_navd88(heights),
        heights.with_columns(
            geoid_height  = array([-26.0, -25.0]),
            height_navd88 = array([27.5, 24.75])
        )
    )


@mark.usefixtures("data")
def test_a_missing_grid_names_the_task_that_fetches_it():
    """
    Asserts that reading heights before the grid is fetched raises
    `FileNotFoundError` naming `mise run data:fetch:geoid`, where PROJ would
    otherwise raise `ProjError` naming the grid's file as not found.
    """
    with raises(FileNotFoundError, match="mise run data:fetch:geoid"):
        GeoidGrid().heights(latitude=array([43.5]), longitude=array([-70.5]))


@mark.network
@mark.parametrize(
    "station",
    (
        Catalog.shipped()
               .anchors.select(KEY, "latitude", "longitude")
               .rows(named=True)
    ),
    ids = lambda station: station[KEY]
)
def test_the_published_grid_reads_what_ngs_serves_at_each_anchor(
    published : GeoidGrid,
    station   : dict[str, object]
):
    """
    Asserts that the geoid height the GEOID18 grid PROJ serves gives at
    each anchor's position matches, within 5 mm, the one NGS's geoid height
    service at https://geodesy.noaa.gov/web_services/geoid.shtml returns for
    model 14, GEOID18. NGS rounds its answer to the millimeter and reports
    the model's own error at each anchor as 3.3 to 4.3 cm.
    """
    served = Fetched.answered(
        "https://geodesy.noaa.gov/api/geoid/ght",
        lat   = f"{station['latitude']}",
        lon   = f"{station['longitude']}",
        model = "14"
    ).json()

    assert served["geoidModel"] == "GEOID18"
    assert published.heights(
        latitude  = array([station["latitude"]]),
        longitude = array([station["longitude"]])
    ).tolist() == [approx(served["geoidHeight"], abs=0.005)]


@mark.network
@mark.parametrize(
    ("meters", "rise"),
    [
        param(PipelineConfig().radius_m, 0.09, id="radius"),
        param(PipelineConfig().reach_m, 0.31, id="reach")
    ]
)
def test_the_published_grid_rises_across_a_gauges_reach(
    meters    : float,
    published : GeoidGrid,
    rise      : float
):
    """
    Asserts that the geoid height at a point southeast of Portland,
    8418150, sits 0.09 m above the one at the station at the default
    `radius_m` and 0.31 m above it at the default `reach_m`, the figures
    `GeoidGrid.to_navd88` gives for reading each sample at its own position
    rather than at its gauge's.
    """
    station = Position(array([43.658054]), array([-70.24416]))
    reached = station.toward(meters / Reach.RADIUS, 3 * pi / 4)
    heights = published.heights(
        latitude  = concatenate([station.latitude, reached.latitude]),
        longitude = concatenate([station.longitude, reached.longitude])
    )

    assert heights[1] - heights[0] == approx(rise, abs=0.005)


@mark.network
@mark.parametrize(
    "station",
    (
        Catalog.shipped()
               .anchors.select(KEY, "latitude", "longitude")
               .rows(named=True)
    ),
    ids = lambda station: station[KEY]
)
def test_the_frame_change_and_the_geoid_match_vdatum_at_each_anchor(
    published : GeoidGrid,
    station   : dict[str, object]
):
    """
    Asserts that a height of zero above the ITRF2014 ellipsoid at each
    anchor, measured on 2 July 2025, reaches within 5 mm of the NAVD 88
    height NOAA's VDatum gives through `VdatumConversion`, from ITRF2014
    to NAD83(2011) and NAVD 88 through GEOID18. VDatum rounds its answer to
    the millimeter and is given the same epoch in and out, 2025.4986, the
    decimal year HTDP reads that day as, so it moves no land between them.
    The 5 mm match the geoid check above, since the grid PROJ reads sits
    1.8 mm from NGS's geoid height service at Cutler, 8411060, and VDatum's
    answer there sits 2.4 mm from this chain's.
    """
    served = VdatumConversion.converted(
        epoch_in  = "2025.4986",
        epoch_out = "2025.4986",
        s_h_frame = "ITRF2014",
        s_v_frame = "ITRF2014",
        s_x       = f"{station['longitude']}",
        s_y       = f"{station['latitude']}",
        s_z       = "0",
        t_h_frame = "NAD83_2011",
        t_v_frame = "NAVD88",
        t_v_geoid = "geoid18"
    )
    moved = FrameChange().to_nad83(
        ground(
            station["latitude"],
            station["longitude"],
            datetime(2025, 7, 2, tzinfo=UTC)
        )
    )

    assert published.to_navd88(moved)["height_navd88"].item() == approx(
        served.height,
        abs = 0.005
    )
