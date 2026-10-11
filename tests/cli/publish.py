"""
Pins the `tidemark publish gauges` command, covering what it packs, the
checks that stop it before it sends anything, what a dry run prints, and
what a publish uploads and deletes.
"""

from common.cli      import invoke
from common.releases import Shelf
from common.series   import Held
from common.services import Answered, Answering, HOURLY, VERIFIED, coops_inventory
from pathlib         import Path
from pytest          import MonkeyPatch, mark, param
from shutil          import move

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY
from tidemark.gauges.schemas  import CoopsInventory
from tidemark.gauges.series   import CoopsRequest
from tidemark.gauges.snapshot import Snapshot
from tidemark.geodesy.datums  import Datum
from tidemark.storage.store   import Store


def inventories(catalog: Catalog, *listed: str) -> list[Answered]:
    """
    Builds the inventory of each NOAA station the catalog carries, in its
    order, listing six-minute water levels in March 2025 for each station
    `listed` names and in April 2025 as well for Portland where `listed`
    names it twice, and hourly heights alone for every other station.
    """
    return [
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
    ]


@mark.parametrize("dry", [True, False], ids=["dry run", "publish"])
def test_publish_packs_the_snapshot_and_uploads_it_unless_a_dry_run(
    answering   : Answering,
    catalog     : Catalog,
    dry         : bool,
    held        : Held,
    monkeypatch : MonkeyPatch,
    shelf       : Shelf
):
    """
    Asserts that the command packs every NOAA station's series into the
    snapshot named for today under `data/snapshots/`, naming its size and
    what it holds, and that a dry run sends nothing while a publish uploads
    it and deletes the older snapshot.
    """
    older = Store().snapshots / "gauges-2025-06-03.tar"
    monkeypatch.setenv("GH_TOKEN", "variable")
    Snapshot.packed(older.parent, held(3)).path.rename(older)
    shelf.shelve(older)
    answering(CoopsInventory, *inventories(catalog, "NWLON_8413320", "NWLON_8418150"))
    shelf.sent.clear()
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
    assert [sent[0] for sent in shelf.sent] == (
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
    answering   : Answering,
    catalog     : Catalog,
    held        : Held,
    listed      : tuple[str, ...],
    monkeypatch : MonkeyPatch,
    reported    : str,
    shelf       : Shelf
):
    """
    Asserts that a station missing a month its inventory lists, or holding
    nothing at all, stops the command with a line naming the months before
    anything is sent, exiting 1.
    """
    held(3)
    monkeypatch.setenv("GH_TOKEN", "variable")
    answering(CoopsInventory, *inventories(catalog, *listed))
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (1, reported)
    assert [sent[0] for sent in shelf.sent] == ["repository"]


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
    answering   : Answering,
    catalog     : Catalog,
    datum       : Datum,
    held        : Held,
    monkeypatch : MonkeyPatch,
    previous    : tuple[int, ...],
    reported    : str,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that a store no longer holding a month the newest snapshot on
    the release holds, or fetched with another request than that snapshot
    records, stops the command with a line for each station after reading
    the snapshot and before anything is uploaded, exiting 1.
    """
    older    = Store().snapshots / "gauges-2025-06-03.tar"
    stations = held(*previous)
    monkeypatch.setenv("GH_TOKEN", "variable")

    for series in stations:
        Store().prepare(
            series.directory,
            CoopsRequest(datum=datum, station=series.coops_id)
        )

    Snapshot.packed(older.parent, stations).path.rename(older)
    shelf.shelve(older)
    shelf.shelve(
        Snapshot.packed(tmp_path / "oldest", []).path,
        name = "gauges-2025-06-01.tar"
    )

    for series in stations:
        move(series.directory, tmp_path / series.station)

    held(3)
    answering(CoopsInventory, *inventories(catalog, "NWLON_8413320", "NWLON_8418150"))
    shelf.sent.clear()
    result = invoke("publish", "gauges")

    assert (result.code, result.reported) == (1, reported)
    assert [sent[0] for sent in shelf.sent] == ["repository", "download"]


@mark.usefixtures("held")
def test_publish_refuses_where_no_login_reads_the_repository(
    monkeypatch : MonkeyPatch,
    shelf       : Shelf
):
    """
    Asserts that a repository no token reads, here one the only token cannot
    see on a machine without `gh`, stops the command with a line naming
    it, exiting 1.
    """
    monkeypatch.setenv("GH_TOKEN", "hidden")
    monkeypatch.setenv("PATH", "")
    shelf.refused = {"hidden": 404}
    result        = invoke("publish", "gauges")

    assert (result.code, result.reported) == (
        1, "no GitHub login reads nucapstone/tidemark"
    )


def test_a_dry_run_before_any_release_names_no_snapshot_it_would_replace(
    answering   : Answering,
    catalog     : Catalog,
    held        : Held,
    monkeypatch : MonkeyPatch,
    shelf       : Shelf
):
    """
    Asserts that a dry run against a repository holding no `data` release
    yet, the state the first publish meets, names no snapshot it would
    replace and sends nothing past the read of the repository.
    """
    held(3)
    monkeypatch.setenv("GH_TOKEN", "variable")
    shelf.released = False
    answering(CoopsInventory, *inventories(catalog, "NWLON_8413320", "NWLON_8418150"))
    result = invoke("publish", "gauges", "--dry-run")

    assert result.code == 0
    assert result.unwrapped.endswith(
        "which would replace no snapshot on the data release, and sent nothing"
    )
    assert [sent[0] for sent in shelf.sent] == ["repository"]
