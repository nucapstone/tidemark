"""
Pins the snapshot of the NOAA stations' series, covering the tokens a
seed tries in order and the repository each reads, the release it finds or
creates, the digest a download is held to, the bytes a pack writes, what a
seed moves into place, and the checks a publish runs first.
"""

from collections.abc   import Callable
from common.releases   import Shelf
from common.series     import Held, saved_levels
from common.services   import Answering
from datetime          import UTC, date, datetime
from github            import GithubException
from os                import utime
from pathlib           import Path
from pydantic_core     import to_json
from pytest            import MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from shutil            import move
from tarfile           import open as opened
from tempfile          import TemporaryDirectory
from typing            import Any

from tidemark.gauges          import snapshot
from tidemark.gauges.series   import CoopsRequest, Range
from tidemark.gauges.snapshot import DataRelease, GithubLogin, Snapshot, Unpublished, Unseeded
from tidemark.geodesy.datums  import Datum
from tidemark.pipeline.config import Span
from tidemark.storage.store   import Source, Store

type Signing = Callable[..., None]


def test_a_publish_refuses_a_snapshot_the_release_already_holds(
    shelf    : Shelf,
    tmp_path : Path
):
    """
    Asserts that a publish of a snapshot whose name the release already
    holds raises before uploading or deleting anything.
    """
    (tmp_path / "gauges-2026-10-10.tar").write_bytes(b"months")
    shelf.shelve(tmp_path / "gauges-2026-10-10.tar")

    with raises(Unpublished, match="already holds gauges-2026-10-10.tar"):
        DataRelease(shelf).publish(Snapshot(path=tmp_path / "gauges-2026-10-10.tar"))

    assert shelf.sent == []


@fixture
def accounts(fp: FakeProcess) -> Signing:
    """
    Answers `gh auth status` with the github.com accounts a case names and
    `gh auth token --user` with the token named beside each, refusing the
    read of an account whose token is `None`.

    Returns:
        A function registering those answers, as often as a case calls it.
    """
    def sign(**tokens: str | None):
        """
        Registers the listing of every account `tokens` names and the read
        of each one's token.
        """
        fp.register(
            ["gh", "auth", "status", "--json", "hosts"],
            stdout = to_json(
                {"hosts": {"github.com": [{"login": login} for login in tokens]}}
            )
        )

        for login, token in tokens.items():
            fp.register(
                ["gh", "auth", "token", "--user", login],
                returncode = int(token is None),
                stdout     = f"{token}\n"
            )

    return sign


def test_a_seed_leaves_out_a_gh_account_whose_token_gh_cannot_read(accounts: Signing):
    """
    Asserts that an account whose token `gh auth token` refuses is left out
    while the rest are read.
    """
    accounts(Jybbs="Jybbs-token", gone=None)

    assert [
        (login.source, login.token.get_secret_value())
        for login in GithubLogin.signed_in()
    ] == [("the gh account Jybbs", "Jybbs-token")]


@mark.parametrize(
    "holding, recorded, seeded",
    [
        param(
            {},
            CoopsRequest(station="8418150"),
            ["NWLON_8413320", "NWLON_8418150"],
            id = "both empty"
        ),
        param(
            {"NWLON_8418150": True},
            CoopsRequest(station="8418150"),
            ["NWLON_8413320"],
            id = "one holding a month"
        ),
        param(
            {"NWLON_8418150": False},
            CoopsRequest(station="8418150"),
            ["NWLON_8413320", "NWLON_8418150"],
            id = "one holding its manifest alone"
        ),
        param(
            {},
            CoopsRequest(datum=Datum.NAVD, station="8418150"),
            ["NWLON_8413320"],
            id = "one asking another request"
        )
    ]
)
def test_a_snapshot_seeds_each_station_holding_nothing_that_asks_its_request(
    answering : Answering,
    held      : Held,
    holding   : dict[str, bool],
    recorded  : CoopsRequest,
    seeded    : list[str],
    tmp_path  : Path
):
    """
    Asserts that a seed moves each station's directory into place only where
    the station holds no month, replacing a directory holding its manifest
    alone, and is fetched with the request the directory's manifest records,
    leaving any other station as it stood and no staging directory behind.
    """
    stations = held(3)
    Store().prepare(stations[1].directory, recorded)
    packed = Snapshot.packed(tmp_path / "packed", stations)

    for series in stations:
        move(series.directory, tmp_path / series.station)

    for series in stations:
        if holding.get(series.station):
            saved_levels(
                answering,
                Range.over(Span(date(2025, 5, 1), date(2025, 5, 31))),
                series,
                ("2025-05-01 00:00", 2.0, "v")
            )
        elif series.station in holding:
            series.ranges.prepare(series.request)

    assert [series.station for series in packed.seed(stations)] == seeded
    assert [
        sorted(path.name for path in series.kept) for series in stations
        if series.station in seeded
    ] == [
        ["20250301T000000Z--20250329T000000Z.parquet", "manifest.json", "means.parquet"]
    ] * len(seeded)
    assert sorted(path.name for path in Store().directory(Source.GAUGES).iterdir()) == [
        series.station for series in stations if series.directory.exists()
    ]


@mark.parametrize(
    "previous, lost",
    [
        param((3,), [], id="nothing lost"),
        param(
            (3, 4),
            [
                (
                    "Station 8413320 no longer holds 2025-04, which "
                    "gauges-2025-06-10.tar holds"
                ),
                (
                    "Station 8418150 no longer holds 2025-04, which "
                    "gauges-2025-06-10.tar holds"
                )
            ],
            id = "a month lost"
        )
    ]
)
def test_a_snapshot_names_each_month_the_previous_one_holds_that_it_lacks(
    held     : Held,
    lost     : list[str],
    previous : tuple[int, ...],
    tmp_path : Path
):
    """
    Asserts that comparing a snapshot with the previous one names each month
    the previous one holds that the new one does not.
    """
    older = Snapshot.packed(tmp_path / "older", held(*previous))

    for series in held(3):
        for path in series.ranges.files:
            if not path.name.startswith("202503"):
                path.unlink()

    assert Snapshot.packed(tmp_path / "newer", held(3)).lost(older) == lost


def test_a_seed_matching_no_station_raises_naming_the_snapshot(
    held        : Held,
    monkeypatch : MonkeyPatch,
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that a seed whose snapshot holds none of the stations it is
    handed with the request each is asked with now raises `Unseeded` naming
    the snapshot, seeding nothing, so the fetch names why and about how long
    NOAA takes.
    """
    stations = held(3)
    monkeypatch.setenv("GH_TOKEN", "variable")

    for series in stations:
        Store().prepare(
            series.directory,
            CoopsRequest(datum=Datum.NAVD, station=series.coops_id)
        )

    shelf.shelve(Snapshot.packed(tmp_path, stations).path)

    for series in stations:
        move(series.directory, tmp_path / series.station)

    with raises(
        Unseeded,
        match = "gauges-2025-06-10.tar holds none of the empty stations"
    ):
        Snapshot.seeding(stations, offered=False)

    assert not any(series.directory.exists() for series in stations)


@mark.parametrize(
    "other, named",
    [
        param((), "NWLON_8413320, NWLON_8418150", id="every station"),
        param((1,), "NWLON_8413320", id="one asking another request")
    ]
)
def test_a_seed_names_each_station_it_seeded_and_the_snapshot(
    held        : Held,
    monkeypatch : MonkeyPatch,
    named       : str,
    other       : tuple[int, ...],
    shelf       : Shelf,
    tmp_path    : Path
):
    """
    Asserts that a seed downloads the newest snapshot into
    `data/snapshots/`, unpacks it into a staging directory under
    `data/gauges/`, the file system each station's directory is renamed
    onto, seeds each station it is handed whose request the snapshot
    records, and names those stations and the snapshot.
    """
    stations           = held(3)
    staged: list[Path] = []

    def staging(**given: Any) -> TemporaryDirectory[str]:
        """
        Records the directory each staging directory is made under.
        """
        staged.append(given["dir"])
        return TemporaryDirectory(**given)

    monkeypatch.setenv("GH_TOKEN", "variable")

    for index in other:
        Store().prepare(
            stations[index].directory,
            CoopsRequest(datum=Datum.NAVD, station=stations[index].coops_id)
        )

    shelf.shelve(Snapshot.packed(tmp_path, stations).path)

    for series in stations:
        move(series.directory, tmp_path / series.station)

    monkeypatch.setattr(snapshot, "TemporaryDirectory", staging)

    assert Snapshot.seeding(stations, offered=False) == (
        f"Seeded {named} from gauges-2025-06-10.tar on the data release"
    )
    assert (Store().snapshots / "gauges-2025-06-10.tar").is_file()
    assert staged == [Store().directory(Source.GAUGES)]


def test_a_seed_reads_no_gh_account_where_gh_is_not_installed(monkeypatch: MonkeyPatch):
    """
    Asserts that a machine with no `gh` on its path offers no `gh` account
    rather than ending the fetch.
    """
    monkeypatch.setenv("PATH", "")

    assert list(GithubLogin.signed_in()) == []


@mark.parametrize(
    "variables, logins, sources",
    [
        param({}, [], [], id="none"),
        param(
            {"GH_TOKEN": "variable", "GITHUB_TOKEN": "runner"},
            ["Jybbs", "kaylee"],
            [
                "GH_TOKEN", "GITHUB_TOKEN",
                "the gh account Jybbs", "the gh account kaylee"
            ],
            id = "every source"
        ),
        param(
            {"GITHUB_TOKEN": "runner"},
            ["Jybbs"],
            ["GITHUB_TOKEN", "the gh account Jybbs"],
            id = "one variable"
        )
    ]
)
def test_a_seed_tries_each_token_variable_and_then_each_gh_account_in_turn(
    accounts    : Signing,
    logins      : list[str],
    monkeypatch : MonkeyPatch,
    sources     : list[str],
    variables   : dict[str, str]
):
    """
    Asserts that the tokens a seed tries come from `GH_TOKEN`, then
    `GITHUB_TOKEN`, then each account `gh auth status` lists for github.com,
    in that order, each `gh` token read through `gh auth token --user`.
    """
    for name, value in variables.items():
        monkeypatch.setenv(name, value)

    accounts(**{login: f"{login}-token" for login in logins})

    assert [login.source for login in GithubLogin.candidates()] == sources


def test_a_snapshot_names_each_station_asking_another_request_than_the_previous_one(
    held     : Held,
    tmp_path : Path
):
    """
    Asserts that comparing a snapshot with the previous one names each
    station whose manifest records another request.
    """
    stations = held(3)
    older    = Snapshot.packed(tmp_path / "older", stations)
    Store().prepare(
        stations[1].directory,
        CoopsRequest(datum=Datum.NAVD, station="8418150")
    )

    assert Snapshot.packed(tmp_path / "newer", stations).lost(older)[0] == (
        "Station 8418150 is fetched with another request than gauges-2025-06-10.tar "
        "records"
    )


@mark.parametrize(
    "refused, reader",
    [
        param({}, "variable", id="the first"),
        param({"runner": 401, "variable": 404}, "account", id="past a 404 and a 401")
    ]
)
def test_a_seed_reads_the_repository_with_the_first_token_that_can(
    accounts    : Signing,
    monkeypatch : MonkeyPatch,
    reader      : str,
    refused     : dict[str, int],
    shelf       : Shelf
):
    """
    Asserts that a seed reads the repository with the first token GitHub
    neither refuses nor hides the private repository from.
    """
    monkeypatch.setenv("GH_TOKEN", "variable")
    monkeypatch.setenv("GITHUB_TOKEN", "runner")
    accounts(Jybbs="account")
    shelf.refused = refused

    DataRelease.reached(offered=False)

    assert shelf.sent == [("repository", "nucapstone/tidemark", reader)]


@mark.parametrize(
    "offered, accepted, refused, signed",
    [
        param(False, True, {}, False, id="away from a terminal"),
        param(True, False, {}, False, id="declined"),
        param(True, True, {}, True, id="signed in"),
        param(True, True, {"signed": 404}, False, id="signed in without access")
    ]
)
def test_a_seed_offers_once_to_sign_in_where_no_token_reads_the_repository(
    accepted    : bool,
    accounts    : Signing,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    offered     : bool,
    refused     : dict[str, int],
    shelf       : Shelf,
    signed      : bool
):
    """
    Asserts that where no token reads the private repository, a seed at a
    terminal offers once to sign in through `gh auth login --web`, reads
    the repository with the account it signs in, and otherwise raises naming
    the repository no login reads, an account signed in that cannot see it
    among them.
    """
    asked: list[str] = []

    def ask(cls: type, prompt: str) -> bool:
        """
        Records the offer and answers it as the case names.
        """
        asked.append(prompt)
        return accepted

    monkeypatch.setattr(snapshot.Confirm, "ask", classmethod(ask))
    accounts()
    fp.register(["gh", "auth", "login", "--hostname", "github.com", "--web"])
    accounts(Jybbs="signed")
    shelf.refused = refused

    if signed:
        DataRelease.reached(offered=offered)
    else:
        with raises(Unseeded, match="no GitHub login reads nucapstone/tidemark"):
            DataRelease.reached(offered=offered)

    assert len(asked) == int(offered)
    assert ([
        "gh", "auth", "login", "--hostname", "github.com", "--web"
    ] in fp.calls) == (
        offered and accepted
    )


@mark.parametrize(
    "released, names, newest",
    [
        param(
            False,
            [],
            "nucapstone/tidemark has no data release yet",
            id = "no release"
        ),
        param(
            True,
            ["notes.txt"],
            "the data release holds no snapshot yet",
            id = "no snapshot"
        ),
        param(
            True,
            ["gauges-2026-10-03.tar", "gauges-2026-10-10.tar", "notes.txt"],
            "gauges-2026-10-10.tar",
            id = "the newest"
        )
    ]
)
def test_a_seed_reads_the_newest_snapshot_or_names_why_there_is_none(
    names    : list[str],
    newest   : str,
    released : bool,
    shelf    : Shelf,
    tmp_path : Path
):
    """
    Asserts that a seed reads the snapshot of the latest date the `data`
    release holds, and raises naming a repository with no such release or a
    release holding no snapshot.
    """
    (tmp_path / "asset").touch()
    shelf.released = released

    for name in names:
        shelf.shelve(tmp_path / "asset", name=name)

    release = DataRelease(shelf)

    if newest.startswith("gauges"):
        assert release.newest.name == newest
    else:
        with raises(Unseeded, match=newest):
            release.newest


@mark.parametrize("listed", ["", "sha256:0"], ids=["its own", "another"])
def test_a_seed_holds_a_download_to_the_digest_github_lists(
    listed   : str,
    shelf    : Shelf,
    tmp_path : Path
):
    """
    Asserts that a downloaded snapshot whose SHA-256 digest matches the one
    GitHub lists is read, and that one whose digest differs raises naming
    both.
    """
    (tmp_path / "gauges-2026-10-10.tar").write_bytes(b"months")
    asset   = shelf.shelve(tmp_path / "gauges-2026-10-10.tar", digest=listed)
    release = DataRelease(shelf)

    if listed:
        with raises(Unseeded, match="where the data release lists sha256:0"):
            release.download(asset, tmp_path / "downloaded")
    else:
        assert release.download(
            asset,
            tmp_path / "downloaded"
        ).path.read_bytes() == b"months"


@mark.parametrize(
    "error, line",
    [
        param(
            GithubException(502, {"message": "Bad Gateway"}, {}),
            'GitHub answered 502 {"message": "Bad Gateway"}',
            id = "github"
        ),
        param(
            Unseeded("no GitHub login reads nucapstone/tidemark"),
            "no GitHub login",
            id = "unseeded"
        )
    ]
)
@mark.usefixtures("data")
def test_a_seed_that_reads_no_snapshot_raises_naming_why(
    error       : Exception,
    line        : str,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a seed whose read of the repository fails raises `Unseeded`
    naming why, an error GitHub answers with among the reasons.
    """
    def refuse(cls: type, *, offered: bool) -> DataRelease:
        """
        Fails the read as the case names.
        """
        raise error

    monkeypatch.setattr(DataRelease, "reached", classmethod(refuse))

    with raises(Unseeded, match=line):
        Snapshot.seeding([], offered=False)


def test_a_snapshot_packs_every_file_each_station_keeps_into_the_same_bytes(
    held     : Held,
    tmp_path : Path
):
    """
    Asserts that a snapshot holds each station's manifest, recorded means,
    and months under the station's key, in the order of their names, every
    entry with no time, owner, or group of its own, so packing the same
    files again after their times change writes the same bytes.
    """
    stations = held(3)
    first    = Snapshot.packed(tmp_path / "first", stations)

    for path in Store().directory(Source.GAUGES).rglob("*"):
        utime(path, (1, 1))

    with opened(first.path) as tar:
        members = tar.getmembers()

    assert first.path.name == "gauges-2025-06-10.tar"
    assert first.digest == Snapshot.packed(tmp_path / "second", stations).digest
    assert [member.name for member in members] == [
        f"{station}/{name}"
        for station in ("NWLON_8413320", "NWLON_8418150")
        for name in (
            "20250301T000000Z--20250329T000000Z.parquet", "manifest.json",
            "means.parquet"
        )
    ]
    assert {(
        member.mtime, member.uid, member.gname, member.mode
    ) for member in members} == {(0, 0, "", 0o644)}


@mark.parametrize(
    "months, line",
    [
        param(1, "about 1 minute for 1 month", id="one"),
        param(1561, "about 27 minutes for 1,561 months", id="every month")
    ]
)
def test_a_fetch_without_a_snapshot_names_why_and_about_how_long_noaa_takes(
    line   : str,
    months : int
):
    """
    Asserts that the line a fetch prints where no snapshot was read names
    why and about how long the months it asks NOAA for take at 60 a minute,
    rounded up to the minute.
    """
    assert Unseeded("nucapstone/tidemark has no data release yet").fallback(months) == (
        "Fetching every month from NOAA's CO-OPS Data API, since nucapstone/tidemark "
        f"has no data release yet, which takes {line}"
    )


@mark.parametrize(
    "released, names, deleted",
    [
        param(False, [], [], id="a first snapshot"),
        param(
            True,
            ["gauges-2026-10-03.tar", "notes.txt"],
            ["gauges-2026-10-03.tar"],
            id = "a later one"
        )
    ]
)
def test_a_publish_uploads_the_snapshot_before_deleting_every_older_one(
    deleted  : list[str],
    names    : list[str],
    released : bool,
    shelf    : Shelf,
    tmp_path : Path
):
    """
    Asserts that a publish creates the `data` release as a prerelease never
    marked latest where the repository has none, uploads the snapshot as a
    tar, and only then deletes every older snapshot, leaving any other asset
    in place.
    """
    (tmp_path / "gauges-2026-10-10.tar").write_bytes(b"months")
    shelf.released = released

    for name in names:
        shelf.shelve(tmp_path / "gauges-2026-10-10.tar", name=name)

    assert DataRelease(shelf).publish(
        Snapshot(path=tmp_path / "gauges-2026-10-10.tar")
    ) == deleted
    assert shelf.sent == [
        *(
            []
            if released else
            [(
                "create", "data",
                {
                    "make_latest" : "false",
                    "message"     : (
                        "Snapshots of every NOAA station's water level series, which "
                        "`tidemark fetch gauges` seeds a first fetch from."
                    ),
                    "name"       : "Data",
                    "prerelease" : True
                }
            )]
        ),
        ("upload", "gauges-2026-10-10.tar", "application/x-tar"),
        *(("delete", name) for name in deleted)
    ]
    assert sorted(asset.name for asset in shelf.assets) == sorted(
        {*names, "gauges-2026-10-10.tar"} - set(deleted)
    )


def test_a_snapshot_reads_the_month_and_the_request_of_each_station(
    held     : Held,
    tmp_path : Path
):
    """
    Asserts that a snapshot reads each month it holds as the NOAA station
    id beside the month's first instant, and each station's request keyed by
    its directory.
    """
    packed = Snapshot.packed(tmp_path, held(3, 4))

    assert packed.months == {
        (station, datetime(2025, month, 1, tzinfo=UTC))
        for station in ("8413320", "8418150")
        for month in (3, 4)
    }
    assert packed.requests == {
        "NWLON_8413320" : CoopsRequest(station="8413320"),
        "NWLON_8418150" : CoopsRequest(station="8418150")
    }
