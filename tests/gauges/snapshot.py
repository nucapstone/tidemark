"""
Pins the snapshot of the NOAA stations' series, covering the tokens a
seed tries in order and the repository each reads, the release it finds or
creates, the digest a download is held to, the bytes a pack writes, what a
seed moves into place, and the checks a publish runs first.
"""

from collections.abc   import Callable
from common.releases   import Shelf
from common.series     import Held, requested, saved_levels, utc, vacated, whole_month
from common.services   import Answering
from github            import GithubException
from os                import utime
from pathlib           import Path
from pydantic_core     import to_json
from pytest            import MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from tarfile           import open as opened
from tempfile          import TemporaryDirectory
from unittest.mock     import Mock

from tidemark.credentials.logins import GithubLogin
from tidemark.gauges             import snapshot
from tidemark.gauges.exceptions  import Unseeded
from tidemark.gauges.series      import CoopsRequest
from tidemark.gauges.snapshot    import DataRelease, Snapshot
from tidemark.geodesy.datums     import Datum
from tidemark.storage.store      import Source, Store

type Signing = Callable[..., None]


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

    assert [login.token for login in GithubLogin.signed_in()] == ["Jybbs-token"]


@mark.parametrize(
    "datum, holding, seeded",
    [
        param(
            Datum.STND,
            {},
            ["NWLON_8413320", "NWLON_8418150"],
            id = "both empty"
        ),
        param(
            Datum.STND,
            {"NWLON_8418150": True},
            ["NWLON_8413320"],
            id = "one holding a month"
        ),
        param(
            Datum.STND,
            {"NWLON_8418150": False},
            ["NWLON_8413320", "NWLON_8418150"],
            id = "one holding its manifest alone"
        ),
        param(
            Datum.NAVD,
            {},
            ["NWLON_8413320"],
            id = "one fetched with another request"
        )
    ]
)
def test_a_snapshot_seeds_each_empty_station_whose_request_it_records(
    answering : Answering,
    datum     : Datum,
    held      : Held,
    holding   : dict[str, bool],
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
    requested(datum, stations[1])
    packed = Snapshot.packed(tmp_path / "packed", stations)
    vacated(tmp_path, *stations)

    for series in stations:
        if holding.get(series.station):
            saved_levels(
                answering,
                whole_month(2025, 5),
                series,
                ("2025-05-01 00:00", 2.0, "v")
            )
        elif series.station in holding:
            series.ranges.prepare(series.request)

    assert [series.station for series in packed.seed(stations)] == seeded
    assert [
        sorted(path.name for path in series.kept) for series in stations
        if series.station in seeded
    ] == [[whole_month(2025, 3).name, "manifest.json", "means.parquet"]] * len(seeded)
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
    stations = held(*previous)
    older    = Snapshot.packed(tmp_path / "older", stations)

    for series in stations:
        for path in series.ranges.files:
            if path.name != whole_month(2025, 3).name:
                path.unlink()

    assert Snapshot.packed(tmp_path / "newer", stations).lost(older) == lost


def test_a_seed_matching_no_station_raises_naming_the_snapshot(
    held     : Held,
    shelf    : Shelf,
    tmp_path : Path
):
    """
    Asserts that a seed whose snapshot holds none of the stations it is
    handed with the request each is fetched with now raises `Unseeded`
    naming the snapshot, seeding nothing, so the fetch names why and about
    how long NOAA takes.
    """
    stations = held(3)
    requested(Datum.NAVD, *stations)
    shelf.shelve(Snapshot.packed(tmp_path, stations).path)
    vacated(tmp_path, *stations)

    with raises(
        Unseeded,
        match = "gauges-2025-06-10.tar holds none of the empty stations"
    ):
        Snapshot.seeding(stations, offered=False)

    assert [series.station for series in stations if series.directory.exists()] == []


@mark.parametrize(
    "datum, named",
    [
        param(Datum.STND, "NWLON_8413320, NWLON_8418150", id="every station"),
        param(Datum.NAVD, "NWLON_8413320", id="one fetched with another request")
    ]
)
def test_a_seed_names_each_station_it_seeded_and_the_snapshot(
    datum       : Datum,
    held        : Held,
    monkeypatch : MonkeyPatch,
    named       : str,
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
    stations = held(3)
    staging  = Mock(wraps=TemporaryDirectory)
    requested(datum, stations[1])
    shelf.shelve(Snapshot.packed(tmp_path, stations).path)
    vacated(tmp_path, *stations)
    monkeypatch.setattr(snapshot, "TemporaryDirectory", staging)

    assert Snapshot.seeding(stations, offered=False) == (
        f"Seeded {named} from gauges-2025-06-10.tar on the data release"
    )
    assert (Store().snapshots / "gauges-2025-06-10.tar").is_file()
    assert [made.kwargs["dir"] for made in staging.call_args_list] == [
        Store().directory(Source.GAUGES)
    ]


def test_a_seed_reads_no_gh_account_where_gh_is_not_installed(monkeypatch: MonkeyPatch):
    """
    Asserts that a machine with no `gh` on its path offers no `gh` account
    rather than ending the fetch.
    """
    monkeypatch.setenv("PATH", "")

    assert list(GithubLogin.signed_in()) == []


@mark.parametrize(
    "variables, logins, tokens",
    [
        param({}, [], [], id="none"),
        param(
            {"GH_TOKEN": "variable", "GITHUB_TOKEN": "runner"},
            ["Jybbs", "kaylee"],
            ["variable", "runner", "Jybbs-token", "kaylee-token"],
            id = "every source"
        ),
        param(
            {"GITHUB_TOKEN": "runner"},
            ["Jybbs"],
            ["runner", "Jybbs-token"],
            id = "one variable"
        )
    ]
)
def test_a_seed_tries_each_token_variable_and_then_each_gh_account_in_turn(
    accounts    : Signing,
    logins      : list[str],
    monkeypatch : MonkeyPatch,
    tokens      : list[str],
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

    assert [login.token for login in GithubLogin.candidates()] == tokens


def test_a_snapshot_names_each_station_whose_request_differs_from_the_previous_one(
    held     : Held,
    tmp_path : Path
):
    """
    Asserts that comparing a snapshot with the previous one names each
    station whose manifest records another request.
    """
    stations = held(3)
    older    = Snapshot.packed(tmp_path / "older", stations)
    requested(Datum.NAVD, stations[1])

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
    ask   = Mock(return_value=accepted)
    login = ["gh", "auth", "login", "--hostname", "github.com", "--web"]

    monkeypatch.delenv("GH_TOKEN")
    monkeypatch.setattr(snapshot.Confirm, "ask", ask)
    accounts()
    fp.register(login)
    accounts(Jybbs="signed")
    shelf.refused = refused

    if signed:
        DataRelease.reached(offered=offered)
    else:
        with raises(Unseeded, match="no GitHub login reads nucapstone/tidemark"):
            DataRelease.reached(offered=offered)

    assert ask.call_count == int(offered)
    assert fp.call_count(login) == int(offered and accepted)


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
    tarred   : Path
):
    """
    Asserts that a seed reads the snapshot of the latest date the `data`
    release holds, and raises naming a repository with no such release or a
    release holding no snapshot.
    """
    shelf.released = released

    for name in names:
        shelf.shelve(tarred, name=name)

    release = DataRelease(shelf)

    if newest.startswith("gauges"):
        assert release.newest.name == newest
    else:
        with raises(Unseeded, match=newest):
            release.newest


@mark.parametrize("listed", [param("", id="its own"), param("sha256:0", id="another")])
def test_a_seed_holds_a_download_to_the_digest_github_lists(
    listed   : str,
    shelf    : Shelf,
    tarred   : Path,
    tmp_path : Path
):
    """
    Asserts that a downloaded snapshot whose SHA-256 digest matches the one
    GitHub lists is read, and that one whose digest differs raises naming
    both.
    """
    asset   = shelf.shelve(tarred, digest=listed)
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
        for name in (whole_month(2025, 3).name, "manifest.json", "means.parquet")
    ]
    assert {(
        member.mtime, member.uid, member.gname, member.mode
    ) for member in members} == {(0, 0, "", 0o644)}


@mark.parametrize(
    "months, line",
    [
        param(1, "about 1 minute for 1 month", id="one"),
        param(1561, "about 17 minutes for 1,561 months", id="every month")
    ]
)
def test_a_fetch_without_a_snapshot_names_why_and_about_how_long_noaa_takes(
    line   : str,
    months : int
):
    """
    Asserts that the line a fetch prints where no snapshot was read names
    why and about how long the months it asks NOAA for take at the pace a
    whole fetch of 1,561 months in 980 s sets, rounded up to the minute.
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
    tarred   : Path
):
    """
    Asserts that a publish creates the `data` release as a prerelease never
    marked latest where the repository has none, uploads the snapshot as a
    tar, and only then deletes every older snapshot, leaving any other asset
    in place.
    """
    shelf.released = released

    for name in names:
        shelf.shelve(tarred, name=name)

    assert DataRelease(shelf).publish(Snapshot(path=tarred)) == deleted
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
                        "`tidemark fetch gauges` seeds a station holding no month from."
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
        (station, utc(2025, month, 1))
        for station in ("8413320", "8418150")
        for month in (3, 4)
    }
    assert packed.requests == {
        "NWLON_8413320" : CoopsRequest(station="8413320"),
        "NWLON_8418150" : CoopsRequest(station="8418150")
    }
