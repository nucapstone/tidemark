"""
Pins `GeoidGrid`, covering where its fetch writes the grid, the request
it records beside it, the download it skips once the grid is held, and the
bytes it refuses to keep.
"""

from common.services import Answered, Answering
from hashlib         import sha256
from pytest          import fixture, mark, raises

from tidemark.gauges.schemas     import Fetched
from tidemark.geodesy.exceptions import Unverified
from tidemark.geodesy.geoid      import GeoidGrid
from tidemark.storage.store      import Store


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
    session = answering(Fetched, Answered(content=b"grid"))

    assert grid.fetch() == f"Fetched GEOID18 into {grid.path}, 4 bytes"
    assert [call["url"] for call in session.calls] == [grid.address]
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

    assert grid.fetch() == f"Kept GEOID18 in place at {grid.path}"
    assert grid.path.read_bytes() == b"grid"


@mark.usefixtures("data")
def test_fetch_refuses_bytes_whose_digest_differs_and_writes_no_grid(
    answering : Answering,
    grid      : GeoidGrid
):
    """
    Asserts that an answer whose digest differs from the request's raises
    `Unverified` and leaves no grid and no `.part` file behind, so a later
    fetch downloads the grid again.
    """
    answering(Fetched, Answered(content=b"altered"))

    with raises(Unverified, match=sha256(b"altered").hexdigest()):
        grid.fetch()

    assert [path.name for path in grid.directory.iterdir()] == ["manifest.json"]


def test_the_grid_lands_under_the_geoid_directory(data: Store):
    """
    Asserts that the grid's directory is `data/geoid/` beneath the store's
    root, the directory `tidemark clean` empties beside every other fetch.
    """
    assert GeoidGrid().directory == data.root / "geoid"

