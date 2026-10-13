"""
Pins the `tidemark publish gauges` command, covering what it packs, the
checks that stop it before it sends anything, what a dry run prints, and
what a publish uploads and deletes.
"""

from collections.abc import Callable
from common.cli      import invoke
from common.releases import Shelf
from common.series   import Held, requested, vacated
from common.services import Answered, Answering, HOURLY, VERIFIED, coops_inventory
from github          import GithubException
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from tempfile        import TemporaryDirectory
from unittest.mock   import Mock, call

from tidemark.gauges          import snapshot
from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY
from tidemark.gauges.schemas  import CoopsInventory
from tidemark.gauges.snapshot import Snapshot
from tidemark.geodesy.datums  import Datum
from tidemark.storage.store   import Store

type Inventorying = Callable[..., None]


@fixture
def inventoried(answering: Answering, catalog: Catalog) -> Inventorying:
    """
    Answers the inventory of each NOAA station the catalog carries, in its
    order, without a request reaching CO-OPS.

    Returns:
        A function listing six-minute water levels in March 2025 for each
        station it is given and in April 2025 as well for each station it is
        given twice, and hourly heights alone for every other station.
    """
    def answer(*listed: str):
        """
        Answers each station's inventory as `listed` names it.
        """
        answering(
            CoopsInventory,
            *(
                coops_inventory(
                    (VERIFIED, "2025-03-01 00:00", "2025-03-01 00:00")
                    if station in listed else
                    (HOURLY, "1990-01-01 00:00", "1990-01-01 00:00"),
                    *(
                        [(VERIFIED, "2025-04-01 00:00", "2025-04-01 00:00")]
                        if listed.count(station) > 1 else
                        []
                    )
                )
                for station in catalog.coops[KEY]
            )
        )

    return answer


@mark.parametrize("dry", [param(True, id="dry run"), param(False, id="publish")])
def test_publish_packs_the_snapshot_and_uploads_it_unless_a_dry_run(
    dry         : bool,
    held        : Held,
    inventoried : Inventorying,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that the command packs every NOAA station's series into the
    snapshot named for today under `data/snapshots/`, naming its size and
    what it holds, and that a dry run sends nothing while a publish uploads
    it and deletes the older snapshot.
    """
    shelf.shelve(Snapshot.packed(tmp_path, held(3)).path, name="gauges-2025-06-03.tar")
    inventoried("NWLON_8413320", "NWLON_8418150")
    result = invoke("publish", "gauges", *["--dry-run"] if dry else [])
    size   = (Store().snapshots / "gauges-2025-06-10.tar").stat().st_size

    assert result.code == 0
    assert result.unwrapped == (
        f"Packed gauges-2025-06-10.tar, {size:,} bytes holding 2 months of 2 "
        "stations, "
        + (
            "which would replace gauges-2025-06-03.tar on the data release, and "
            "sent nothing"
            if dry else
            "uploaded it to the data release, and deleted gauges-2025-06-03.tar"
        )
    )
    assert shelf.actions == (
        ["repository", "download"]
        if dry else
        ["repository", "download", "upload", "delete"]
    )


@mark.parametrize(
    "listed, reported",
    [
        param(
            ("NWLON_8413320", "NWLON_8418150", "NWLON_8418150"),
            "NWLON_8418150 lacks 2025-04",
            id = "a gap"
        ),
        param(
            ("NWLON_8413320", "NWLON_8418150", "NWLON_8419870"),
            "NWLON_8419870 lacks 2025-03",
            id = "a station holding nothing"
        )
    ]
)
def test_publish_refuses_a_snapshot_a_station_lacks_a_month_of(
    held        : Held,
    inventoried : Inventorying,
    listed      : tuple[str, ...],
    reported    : str,
    shelf       : Shelf
):
    """
    Asserts that a station missing a month its inventory lists, or holding
    nothing at all, stops the command with a line naming the months before
    anything is sent, exiting 1.
    """
    held(3)
    inventoried(*listed)
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (1, reported)
    assert shelf.actions == ["repository"]


@mark.parametrize(
    "previous, datum, reported",
    [
        param(
            (3, 4),
            Datum.STND,
            (
                "Station 8413320 no longer holds 2025-04, which gauges-2025-06-03.tar "
                "holds Station 8418150 no longer holds 2025-04, which "
                "gauges-2025-06-03.tar holds"
            ),
            id = "a month lost"
        ),
        param(
            (3,),
            Datum.NAVD,
            (
                "Station 8413320 is fetched with another request than "
                "gauges-2025-06-03.tar records Station 8418150 is fetched with "
                "another request than gauges-2025-06-03.tar records"
            ),
            id = "another request"
        )
    ]
)
def test_publish_refuses_a_snapshot_losing_what_the_newest_one_holds(
    datum       : Datum,
    held        : Held,
    inventoried : Inventorying,
    monkeypatch : MonkeyPatch,
    previous    : tuple[int, ...],
    reported    : str,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that a store no longer holding a month the newest snapshot
    on the release holds, or fetched with another request than that
    snapshot records, stops the command with a line for each station
    after reading the snapshot, downloaded into a scratch directory under
    `data/snapshots/`, and before anything is uploaded, exiting 1.
    """
    scratch  = Mock(wraps=TemporaryDirectory)
    stations = held(*previous)
    monkeypatch.setattr(snapshot, "TemporaryDirectory", scratch)
    requested(datum, *stations)
    shelf.shelve(Snapshot.packed(tmp_path, stations).path, name="gauges-2025-06-03.tar")
    shelf.shelve(
        Snapshot.packed(tmp_path / "oldest", []).path,
        name = "gauges-2025-06-01.tar"
    )
    vacated(tmp_path, *stations)
    held(3)
    inventoried("NWLON_8413320", "NWLON_8418150")
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (1, reported)
    assert shelf.actions == ["repository", "download"]
    assert scratch.call_args_list == [call(dir=Store().snapshots, prefix=".previous-")]


@mark.parametrize("dry", [param(True, id="dry run"), param(False, id="publish")])
def test_publish_refuses_a_snapshot_whose_name_the_release_already_holds(
    dry         : bool,
    held        : Held,
    inventoried : Inventorying,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that a snapshot whose name the release already holds, as
    one packed earlier the same day does, stops a dry run as much as a
    publish with a line naming it, before anything is uploaded or deleted,
    exiting 1.
    """
    shelf.shelve(Snapshot.packed(tmp_path, held(3)).path)
    inventoried("NWLON_8413320", "NWLON_8418150")
    result = invoke("publish", "gauges", *["--dry-run"] if dry else [])

    assert (result.code, result.reported) == (
        1, "The data release already holds gauges-2025-06-10.tar"
    )
    assert shelf.actions == ["repository", "download"]


def test_a_dry_run_before_any_release_names_no_snapshot_it_would_replace(
    held        : Held,
    inventoried : Inventorying,
    shelf       : Shelf
):
    """
    Asserts that a dry run against a repository holding no `data` release
    yet, the state the first publish meets, names no snapshot it would
    replace and sends nothing past its reads of the repository and the
    release.
    """
    held(3)
    shelf.released = False
    inventoried("NWLON_8413320", "NWLON_8418150")
    result = invoke("publish", "gauges", "--dry-run")

    assert result.code == 0
    assert result.unwrapped.endswith(
        "which would replace no snapshot on the data release, and sent nothing"
    )
    assert shelf.actions == ["repository"]


def test_publish_deletes_no_older_snapshot_where_github_refuses_the_upload(
    held        : Held,
    inventoried : Inventorying,
    monkeypatch : MonkeyPatch,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that an upload GitHub answers with an error stops the command
    with the line naming it, exiting 1, and leaves every older snapshot on
    the release.
    """
    def refuse(path: str, *, content_type: str):
        """
        Answers the upload with the error GitHub raises for a failed one.
        """
        raise GithubException(502, {"message": "Bad Gateway"}, {})

    shelf.shelve(Snapshot.packed(tmp_path, held(3)).path, name="gauges-2025-06-03.tar")
    inventoried("NWLON_8413320", "NWLON_8418150")
    monkeypatch.setattr(shelf, "upload_asset", refuse)
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (1, '502 {"message": "Bad Gateway"}')
    assert [asset.name for asset in shelf.assets] == ["gauges-2025-06-03.tar"]


def test_publish_refuses_a_newest_snapshot_no_tar_reader_opens(
    held        : Held,
    inventoried : Inventorying,
    shelf       : Shelf,
    tarred      : Path
):
    """
    Asserts that a newest snapshot on the release that is not a tar stops
    the command with the line naming why it could not be read, after
    downloading it and before anything is uploaded, exiting 1.
    """
    held(3)
    shelf.shelve(tarred, name="gauges-2025-06-03.tar")
    inventoried("NWLON_8413320", "NWLON_8418150")
    result = invoke("publish", "gauges")

    assert result.code == 1
    assert result.reported.startswith("file could not be opened successfully")
    assert shelf.actions == ["repository", "download"]


def test_publish_refuses_a_newest_snapshot_whose_digest_differs(
    held        : Held,
    inventoried : Inventorying,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that a newest snapshot whose bytes read as another digest than
    the one GitHub lists for it stops the command with a line naming both,
    before anything is uploaded, exiting 1.
    """
    packed = Snapshot.packed(tmp_path, held(3))
    shelf.shelve(packed.path, digest="sha256:0", name="gauges-2025-06-03.tar")
    inventoried("NWLON_8413320", "NWLON_8418150")
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (
        1,
        f"gauges-2025-06-03.tar reads as {packed.digest}, where the data release "
        "lists sha256:0"
    )
    assert shelf.actions == ["repository", "download"]


@mark.usefixtures("data")
def test_publish_refuses_where_no_login_reads_the_repository(
    monkeypatch : MonkeyPatch,
    shelf       : Shelf
):
    """
    Asserts that a repository no token reads, here one the only token cannot
    see on a machine without `gh`, stops the command with a line naming
    it, exiting 1.
    """
    monkeypatch.setenv("PATH", "")
    shelf.refused = {"variable": 404}
    result        = invoke("publish", "gauges")

    assert (result.code, result.reported) == (
        1, "no GitHub login reads nucapstone/tidemark"
    )


def test_publish_stops_where_the_inventory_answers_with_an_error(
    answering : Answering,
    held      : Held,
    shelf     : Shelf
):
    """
    Asserts that a CO-OPS data inventory answering a station with an error
    stops the command with the line naming it, before anything is uploaded,
    exiting 1.
    """
    held(3)
    answering(CoopsInventory, Answered(status_code=503))
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (1, "503 for https://service.test/asked")
    assert shelf.actions == ["repository"]
