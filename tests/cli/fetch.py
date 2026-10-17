"""
Pins the `tidemark fetch` commands, covering which gauges `gauges` fetches,
the flags it passes each one, how many it fetches at once, and what it
prints for each, the passes `swot` lists, downloads, and keeps, the login
it reads or asks for and the table it writes, and the names and the answers
each refuses.
"""

from collections.abc    import Callable, Iterable
from common.cli         import invoke
from common.credentials import account, rejection, unavailable
from common.granules    import Archive, kin, listed
from common.releases    import Releasing, tarred
from common.series      import saved_levels, utc, whole_month
from common.services    import Answering
from concurrent.futures import Executor, Future
from dataclasses        import dataclass, field
from importlib          import import_module
from pathlib            import Path
from polars             import read_parquet
from pyarrow            import ArrowInvalid
from pytest             import CaptureFixture, MonkeyPatch, fixture, mark, param
from pytest_subprocess  import FakeProcess
from requests           import ConnectionError as Unreachable, HTTPError
from rich.console       import Console
from rich.progress      import Progress, TaskID
from rich.prompt        import Confirm
from shutil             import rmtree
from threading          import Barrier
from time_machine       import TimeMachineFixture
from types              import SimpleNamespace
from unittest.mock      import MagicMock, Mock, call

from tidemark.cli.fetch          import estimated
from tidemark.credentials.logins import AvisoLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.frames      import KEY
from tidemark.gauges.ranges      import Range
from tidemark.gauges.series      import CoopsSeries, ErddapSeries
from tidemark.pipeline.config    import Variant
from tidemark.storage.releases   import Pack
from tidemark.storage.store      import Store
from tidemark.swot.aviso         import AvisoPass
from tidemark.swot.schemas       import Granule, Listing, Subset

type Asked     = tuple[str, bool]
type Searching = Callable[..., None]
# `UNRELEASED` is the line a NOAA fetch prints where `release` answers as `gh`
# does for a repository with no published release.
UNRELEASED = "Seeded no NOAA month, since gh answered release not found"


@fixture
def archive(archive: Archive, authenticate: MagicMock, data: Store) -> Archive:
    """
    Takes the stand-in for PO.DAAC's archive and points every source of a
    login at a login Earthdata accepts, with every fetch landing under the
    test's own data root.
    """
    authenticate.return_value = account(token="token")

    return archive


@fixture
def fetching(
    data        : Store,
    monkeypatch : MonkeyPatch,
    release     : FakeProcess
) -> list[Asked]:
    """
    Stands in for each gauge's fetch from the ERDDAP and for the months a
    NOAA station asks for and saves, so the command runs without a request
    reaching either service, with every fetch landing under the test's own
    data root.

    Returns:
        The station and the refresh each fetch was given, in the order the
        fetches ran.
    """
    asked: list[Asked] = []

    def fetch(series: ErddapSeries, *, refresh: bool) -> str:
        """
        Records what `series` was fetched with and returns the line a fetch
        of it prints.
        """
        asked.append((series.station, refresh))
        return f"Fetched {series.station}"

    def months(series: CoopsSeries, *, refresh: bool) -> list[Range]:
        """
        Records what `series` was asked with and names one month for it.
        """
        asked.append((series.station, refresh))
        return [whole_month(2025, 6)]

    def sent(
        self     : CoopsSeries,
        months   : Iterable[Range],
        requests : Executor
    ) -> list[Future[Range]]:
        """
        Hands back each month it is handed through `requests`, sending none.
        """
        return [requests.submit(lambda month: month, month) for month in months]

    def save(self: CoopsSeries, answers: Iterable[Future[Range]]) -> str:
        """
        Reads each month it is handed and returns the line a fetch of the
        station prints, naming how many it read.
        """
        landed = [each.result() for each in answers]

        return f"Fetched {len(landed)} month of {self.station}"

    monkeypatch.setattr(CoopsSeries, "months", months)
    monkeypatch.setattr(CoopsSeries, "save", save)
    monkeypatch.setattr(CoopsSeries, "sent", sent)
    monkeypatch.setattr(ErddapSeries, "fetch", fetch)

    return asked


@fixture
def granules() -> list[Granule]:
    """
    Lists the two passes the search lists in every case below that lists
    any.
    """
    return listed(214, 242)


@fixture
def listing(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    release     : FakeProcess
) -> Searching:
    """
    Answers the search with the passes given, the two in `granules` unless a
    case names others, each in the file the search names, so no case reaches
    Earthdata, with every fetch landing under the test's own data root.

    Returns:
        A function setting what the search lists.
    """
    def answer(listed: list[Granule] | None = None):
        """
        Makes the search list `listed`, or `granules` when nothing is given.
        """
        found = granules if listed is None else listed
        monkeypatch.setattr(
            Listing,
            "searched",
            classmethod(
                lambda cls, subset: cls(
                    [kin(granule, subset.variant) for granule in found]
                )
            )
        )

    answer()

    return answer


@fixture
def totals(monkeypatch: MonkeyPatch) -> list[tuple[str, float | None]]:
    """
    Records each bar a fetch adds to its progress display, which
    `Progress.track` adds once it starts counting.

    Returns:
        The description of each bar beside the total it counts toward, in
        the order the bars were added.
    """
    added: list[tuple[str, float | None]] = []
    adding = Progress.add_task

    def add_task(self: Progress, description: str, **given: object) -> TaskID:
        """
        Records the bar's description and total before adding it.
        """
        added.append((description, given["total"]))

        return adding(self, description, **given)

    monkeypatch.setattr(Progress, "add_task", add_task)

    return added


@mark.usefixtures("fetching")
def test_fetch_counts_each_noaa_stations_months_on_a_bar_of_its_own(
    totals: list[tuple[str, float | None]]
):
    """
    Asserts that each NOAA station's months are counted on a bar naming the
    station, whose total is the months the station asks for, while a gauge
    fetched from the ERDDAP takes no bar.
    """
    invoke("fetch", "gauges", "Hohonu_tide_Bath_ME", "NWLON_8418150")

    assert totals == [("Fetching NWLON_8418150", 1)]


@mark.parametrize("attached", [param(True, id="terminal"), param(False, id="piped")])
@mark.usefixtures("fetching")
def test_fetch_draws_its_bars_only_at_a_terminal(
    attached    : bool,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a gauge fetch draws the bars counting each NOAA station's
    months where its console is a terminal, and hides them elsewhere.
    """
    hidden: list[bool] = []
    starting           = Progress.start

    def start(self: Progress):
        """
        Records whether the bars are hidden before starting them.
        """
        hidden.append(self.disable)
        starting(self)

    monkeypatch.setattr(Console, "is_terminal", property(lambda self: attached))
    monkeypatch.setattr(Progress, "start", start)
    invoke("fetch", "gauges", "NWLON_8418150")

    assert hidden == [not attached]


def test_fetch_fetches_each_named_gauge_and_prints_its_line_in_turn(
    capsys   : CaptureFixture,
    fetching : list[Asked]
):
    """
    Asserts that each gauge named on the command line is fetched once,
    however often it is named, with the refresh the flag gives, a NOAA
    station through the months it asks for, and that the line each fetch
    returns is printed in the order the gauges were first named, every gauge
    fetched from the ERDDAP ahead of every NOAA station.
    """
    result = invoke(
        "fetch",
        "gauges",
        "NWLON_8418150",
        "USGS_tide_Saco_ME",
        "Hohonu_tide_Bath_ME",
        "USGS_tide_Saco_ME",
        "--refresh"
    )

    assert result.code == 0
    assert capsys.readouterr().out.splitlines() == [
        "Fetched USGS_tide_Saco_ME", "Fetched Hohonu_tide_Bath_ME",
        "Fetched 1 month of NWLON_8418150"
    ]
    assert sorted(fetching) == [
        ("Hohonu_tide_Bath_ME", True),
        ("NWLON_8418150", True),
        ("USGS_tide_Saco_ME", True)
    ]


@mark.parametrize(
    "failure",
    [
        param(
            ArrowInvalid("Parquet magic bytes not found in footer"),
            id = "not parquet"
        ),
        param(HTTPError("502 Server Error: Bad Gateway"), id="refused")
    ]
)
@mark.parametrize(
    "kind, method, station",
    [
        param(ErddapSeries, "fetch", "USGS_tide_Saco_ME", id="erddap"),
        param(CoopsSeries, "months", "NWLON_8418150", id="noaa")
    ]
)
@mark.usefixtures("fetching")
def test_fetch_names_a_gauge_that_failed_and_fetches_every_other(
    capsys      : CaptureFixture,
    failure     : Exception,
    kind        : type,
    method      : str,
    monkeypatch : MonkeyPatch,
    station     : str
):
    """
    Asserts that a gauge whose fetch the server refused, or answered with
    a file that is not Parquet, is named on a line of its own while every
    other gauge is still fetched and printed, a NOAA station's as much as
    one fetched from the ERDDAP, and that the command then exits 1.
    """
    def fail(series: CoopsSeries | ErddapSeries, **_: object) -> str:
        """
        Fails the fetch of the gauge `station` names as its service did, and
        fetches any other.
        """
        if series.station == station:
            raise failure
        return f"Fetched {series.station}"

    monkeypatch.setattr(kind, method, fail)
    result = invoke("fetch", "gauges", station, "Hohonu_tide_Bath_ME")

    assert result.code == 1
    assert result.reported == f"{station} failed to fetch: {failure}"
    assert capsys.readouterr().out.splitlines() == ["Fetched Hohonu_tide_Bath_ME"]


@mark.parametrize(
    "months, line",
    [
        param(
            1,
            "Fetching 1 month from NOAA's CO-OPS Data API, which takes about 1 minute",
            id = "one"
        ),
        param(
            1561,
            (
                "Fetching 1,561 months from NOAA's CO-OPS Data API, which takes about "
                "12 minutes"
            ),
            id = "every station"
        )
    ]
)
def test_a_fetch_names_about_how_long_its_months_from_noaa_take(line: str, months: int):
    """
    Asserts that the line a fetch prints before asking NOAA for its months
    names how many there are and about how long they take, at the pace a
    whole fetch of every NOAA station measured.
    """
    assert estimated(months) == line


@mark.usefixtures("fetching")
def test_fetch_names_how_long_noaa_takes_before_asking_for_stations_holding_nothing():
    """
    Asserts that a fetch of NOAA stations holding no month prints how many
    months it asks NOAA for and about how long they take.
    """
    result = invoke(
        "fetch",
        "gauges",
        "NWLON_8418150",
        "8419317",
        "Hohonu_tide_Bath_ME"
    )

    assert result.unwrapped == (
        f"{UNRELEASED} Fetching 2 months from NOAA's CO-OPS Data API, which takes "
        "about 1 minute"
    )


@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_noaa_takes_where_any_station_holds_nothing(
    answering : Answering,
    catalog   : Catalog
):
    """
    Asserts that a fetch of a NOAA station holding a month beside one
    holding none prints the estimate for the months both ask NOAA for.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        catalog.series("NWLON_8418150")[0],
        ("2025-06-01 00:00", 1.0, "v")
    )

    assert invoke("fetch", "gauges", "NWLON_8418150", "8419317").unwrapped == (
        f"{UNRELEASED} Fetching 2 months from NOAA's CO-OPS Data API, which takes "
        "about 1 minute"
    )


@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_noaa_takes_once_a_station_records_another_request(
    answering : Answering,
    catalog   : Catalog
):
    """
    Asserts that a fetch of a NOAA station holding a month under another
    request than it is fetched with prints the estimate, since NOAA is asked
    for the station's whole record again.
    """
    portland = catalog.series("NWLON_8418150")[0]
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    manifest = Store.manifest(portland.directory)
    manifest.write_text(manifest.read_text().replace('"stnd"', '"mllw"'))

    assert invoke("fetch", "gauges", "NWLON_8418150").unwrapped == (
        f"{UNRELEASED} Fetching 1 month from NOAA's CO-OPS Data API, which takes "
        "about 1 minute"
    )


@mark.usefixtures("fetching")
def test_fetch_names_no_estimate_where_no_month_is_asked_for(monkeypatch: MonkeyPatch):
    """
    Asserts that a fetch of a NOAA station holding nothing prints no
    estimate where the station asks NOAA for no month.
    """
    monkeypatch.setattr(CoopsSeries, "months", lambda series, *, refresh: [])

    assert invoke("fetch", "gauges", "NWLON_8418150").unwrapped == UNRELEASED


def test_fetch_refuses_a_name_the_station_catalog_does_not_list(
    capsys   : CaptureFixture,
    catalog  : Catalog,
    fetching : list[Asked]
):
    """
    Asserts that a name the station catalog does not list exits 1 naming it
    beside the gauges the catalog does list, and that nothing is fetched,
    not even the names the catalog lists.
    """
    assert invoke("fetch", "gauges", "Hohonu_tide_Bath_ME", "NWLON_0000000").code == 1
    assert capsys.readouterr().out.splitlines() == [
        "NWLON_0000000 is not in the station catalog",
        f"The station catalog lists {', '.join(catalog.stations[KEY])}"
    ]
    assert fetching == []


@mark.usefixtures("listing", "threaded")
def test_fetching_again_downloads_only_the_passes_that_failed(
    archive  : Archive,
    granules : list[Granule]
):
    """
    Asserts that a pass whose download fails leaves the others in place and
    the table written from them, exits 1 naming how many failed, and is the
    only pass the next fetch downloads.
    """
    archive.failing = {granules[1].name}
    failed          = invoke("fetch", "swot", "--threads", "2")
    archive.failing.clear()
    archive.asked.clear()
    result = invoke("fetch", "swot")

    assert failed.code == 1
    assert "fetching 1 and keeping 0 from an earlier fetch" in failed.unwrapped
    assert failed.reported == (
        "1 of the passes listed failed to fetch, and the next fetch requests them "
        "again"
    )
    assert result.code == 0
    assert archive.asked == [granules[1].name]
    assert "fetching 1 and keeping 1 from an earlier fetch" in result.unwrapped


@mark.usefixtures("archive", "listing", "threaded")
def test_fetching_again_keeps_every_pass_without_logging_in(authenticate: MagicMock):
    """
    Asserts that a second fetch downloads nothing and reads no login, since
    every listed pass is already present.
    """
    invoke("fetch", "swot")
    authenticate.side_effect = unavailable()

    result = invoke("fetch", "swot")

    assert result.code == 0
    assert (
        "fetching 0 and keeping 2 from an earlier fetch, where 0 hold no sample "
        "within reach, and wrote 12 samples"
    ) in result.unwrapped


@mark.usefixtures("archive", "listing", "prompted", "terminal", "threaded")
def test_fetching_asks_for_a_login_at_a_terminal_where_none_is_saved():
    """
    Asserts that a fetch run at a terminal with no login saved opens the
    prompt `tidemark login earthdata` opens, prints the line that command
    prints, and goes on to download every pass.
    """
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert "Logged in to NASA Earthdata as jybbs, with a token that expires on" in (
        result.unwrapped
    )
    assert "Listed 2" in result.unwrapped


@mark.usefixtures("listing", "terminal", "typed")
def test_fetching_at_a_terminal_stops_on_a_login_earthdata_rejects(
    archive      : Archive,
    authenticate : MagicMock
):
    """
    Asserts that a fetch run at a terminal with no login saved exits 1,
    downloading nothing, where Earthdata rejects the login typed at the
    prompt `tidemark login earthdata` opens.
    """
    authenticate.side_effect = [unavailable(), unavailable(), rejection()]
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the login typed at the prompt (rejected), so "
        "nothing was written."
    )
    assert archive.asked == []


@mark.usefixtures("listing", "threaded")
def test_fetching_counts_a_pass_holding_no_sample_within_reach(
    archive  : Archive,
    granules : list[Granule]
):
    """
    Asserts that a pass whose footprint touches the box but holds no sample
    within reach of a gauge is kept and counted apart, with the table
    written from the other pass alone.
    """
    archive.remote = {granules[0].name}
    result         = invoke("fetch", "swot")

    assert result.code == 0
    assert "where 1 hold no sample within reach, and wrote 6" in result.unwrapped


def test_fetch_without_a_name_fetches_every_gauge_the_catalog_lists(
    catalog  : Catalog,
    fetching : list[Asked]
):
    """
    Asserts that naming no gauge fetches every gauge the station catalog
    lists, the NOAA stations among them, each without a refresh.
    """
    invoke("fetch", "gauges")

    assert sorted(fetching) == [
        (station, False) for station in sorted(catalog.stations[KEY])
    ]


@mark.usefixtures("listing", "threaded")
def test_fetching_counts_passes_in_its_progress_bar(
    archive  : Archive,
    granules : list[Granule],
    totals   : list[tuple[str, float | None]]
):
    """
    Asserts that the progress bar of each file a fetch keeps counts toward
    the passes it requests rather than their bytes, so a rerun counts toward
    only the passes still missing, here the Expert pass that failed.
    """
    archive.failing = {granules[1].name}
    invoke("fetch", "swot")
    archive.failing.clear()
    invoke("fetch", "swot")

    assert totals == [
        ("Fetching Level 2 Expert passes", 2),
        ("Fetching Level 2 Unsmoothed passes", 2),
        ("Fetching Level 2 Expert passes", 1),
        ("Fetching Level 2 Unsmoothed passes", 0)
    ]


@mark.usefixtures("archive", "listing", "threaded")
def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    data     : Store,
    granules : list[Granule]
):
    """
    Asserts that a first fetch downloads both passes into the directory of
    the Expert file and then into that of the Unsmoothed file, within the
    reach each takes, and writes each file's samples beside its passes,
    where each Unsmoothed sample carries the corrections of the Expert
    sample nearest it, once the seed of each file names why it seeded no
    pass.
    """
    result       = invoke("fetch", "swot")
    seed, *lines = result.unwrapped.split(" Listed ")
    swot         = data.root / "swot" / "SWOT_L2_LR_SSH_D"
    expert       = read_parquet(swot / "Expert" / "samples.parquet")
    smoothed     = read_parquet(swot / "Unsmoothed" / "samples.parquet")

    assert result.code == 0
    assert seed == (
        "Seeded no Level 2 Expert pass, since gh answered release not found Seeded "
        "no Level 2 Unsmoothed pass, since gh answered release not found"
    )
    assert lines[0].startswith(
        "2 passes over the box around every gauge's 50 km reach, fetching 2 and "
        "keeping 0 from an earlier fetch, where 0 hold no sample within reach, and "
        "wrote 12 samples to"
    )
    assert lines[1].startswith(
        "2 passes over the box around every gauge's 50 km reach, fetching 2 and "
        "keeping 0 from an earlier fetch, where 0 hold no sample within reach, and "
        "wrote 24 samples to"
    )

    for variant in (Variant.EXPERT, Variant.UNSMOOTHED):
        assert sorted(path.name for path in (swot / variant).iterdir()) == [
            *sorted(kin(granule, variant).name for granule in granules),
            "manifest.json", "samples.parquet"
        ]

    assert smoothed["dac"].is_in(expert["dac"].implode()).all()


@mark.usefixtures("listing")
def test_fetching_refuses_a_login_earthdata_rejects(authenticate: MagicMock):
    """
    Asserts that a saved login Earthdata rejects ends the fetch with one
    line carrying what Earthdata answered.
    """
    authenticate.side_effect = rejection("invalid_credentials")
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the saved login (invalid_credentials), so nothing was "
        "downloaded."
    )


def test_fetching_refuses_when_earthdata_lists_no_pass(
    data    : Store,
    listing : Searching
):
    """
    Asserts that a search listing no pass over the box around the gauges
    writes nothing and exits 1, naming each file and its reach.
    """
    listing([])
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == (
        "NASA Earthdata lists no Level 2 Expert pass over the box around every "
        "gauge's 50 km reach NASA Earthdata lists no Level 2 Unsmoothed pass over the "
        "box around every gauge's 50 km reach"
    )
    assert not (data.root / "swot").exists()


@mark.usefixtures("listing", "threaded")
def test_fetching_refuses_when_every_download_fails(
    archive  : Archive,
    data     : Store,
    granules : list[Granule]
):
    """
    Asserts that a fetch left holding no pass of either file writes no table
    and exits 1.
    """
    archive.failing = {
        kin(granule, variant).name
        for granule in granules
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    }
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == (
        "Every one of the 2 passes listed failed to fetch Every one of the 2 passes "
        "listed failed to fetch"
    )
    assert not list(data.root.rglob("samples.parquet"))


@mark.parametrize("terminal", [False], ids=["detached"], indirect=True)
@mark.usefixtures("listing", "terminal")
def test_fetching_refuses_without_a_saved_login_where_no_terminal_can_answer(
    authenticate: MagicMock
):
    """
    Asserts that a fetch with passes to download, no login saved, and no
    terminal to type one at exits 1 naming the task that saves one.
    """
    authenticate.side_effect = unavailable()
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported.startswith(
        "No NASA Earthdata login is saved, so nothing was downloaded. Run `mise run "
        "data:login:earthdata`"
    )


@mark.usefixtures("service", "threaded")
def test_fetching_requests_the_lines_of_each_pass_the_opendap_service_serves(
    archive : Archive,
    listing : Searching
):
    """
    Asserts that every listed pass the OPeNDAP service serves is fetched
    through it, with nothing downloaded whole, and counted and written into
    the table as a whole download would be.
    """
    listing(listed(214, 242, served=True))
    result = invoke("fetch", "swot")

    assert result.code == 0
    assert (
        "fetching 2 and keeping 0 from an earlier fetch, where 0 hold no sample "
        "within reach, and wrote 12 samples"
    ) in result.unwrapped
    assert archive.asked == []


@dataclass
class Prompt:
    """
    Stands in for the terminal a large fetch asks at, recording each
    question it is asked and answering `answer`, where `attached` says
    whether a terminal is attached at all.
    """

    answer   : bool      = False
    asked    : list[str] = field(default_factory=list)
    attached : bool      = True

    def ask(self, prompt: str, **given: object) -> bool:
        """
        Records `prompt` and answers `answer`.
        """
        self.asked.append(prompt)

        return self.answer


@fixture
def large(monkeypatch: MonkeyPatch) -> Prompt:
    """
    Makes every fetch large enough to ask before it requests a pass, by
    lowering the gigabytes it asks from to none, and answers at a stand-in
    terminal.

    Returns:
        The terminal, which a case sets to answer yes or to be detached.
    """
    prompt   = Prompt()
    commands = import_module("tidemark.cli.fetch")
    monkeypatch.setattr(commands, "ASKED_FROM", 0)
    monkeypatch.setattr(
        commands,
        "stdin",
        SimpleNamespace(isatty=lambda: prompt.attached)
    )
    monkeypatch.setattr(Confirm, "ask", prompt.ask)

    return prompt


@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_asks_first_and_fetches_nothing_on_no(data: Store, large: Prompt):
    """
    Asserts that a fetch coming to its threshold names each file's passes,
    size, and time at the terminal and asks before requesting any, where an
    answer of no fetches nothing and exits 0.
    """
    assert invoke("fetch", "swot").code == 0
    assert " ".join(" ".join(large.asked).split()) == (
        "Level 2 Expert: 2 passes, about 0.0 GB, at least 0:00:18 at 2 requests at "
        "once Level 2 Unsmoothed: 2 passes, about 0.0 GB, at least 0:00:27 at 2 "
        f"requests at once Fetch about 0.0 GB over at least 0.0 hours into {data.root}?"
    )
    assert not list(data.root.rglob("*.nc"))


@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_declined_leaves_what_another_fetch_kept(
    data  : Store,
    large : Prompt
):
    """
    Asserts that an answer of no leaves in place a directory whose manifest
    records another fetch, which the fetch would have emptied had it gone
    on, and that the prompt counts every listed pass as missing from it.
    """
    kept = data.root / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"
    kept.mkdir(parents=True)
    (kept / "manifest.json").write_text('{"reach": "another"}')
    (kept / "part.nc").write_bytes(b"a part another fetch kept")

    assert invoke("fetch", "swot").code == 0
    assert "Level 2 Expert: 2 passes" in " ".join(" ".join(large.asked).split())
    assert sorted(path.name for path in kept.iterdir()) == ["manifest.json", "part.nc"]


@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_goes_on_once_the_answer_is_yes(large: Prompt):
    """
    Asserts that an answer of yes at the prompt fetches every pass.
    """
    large.answer = True
    result       = invoke("fetch", "swot")

    assert result.code == 0
    assert "fetching 2 and keeping 0" in result.unwrapped


@mark.parametrize(
    ("given", "code", "said"),
    [
        ([], 1, "Pass `--yes` to fetch it anyway."),
        (["--yes"], 0, "fetching 2 and keeping 0")
    ],
    ids = ["refused", "answered ahead"]
)
@mark.usefixtures("archive", "listing", "threaded")
def test_a_large_fetch_without_a_terminal_needs_yes(
    code  : int,
    given : list[str],
    large : Prompt,
    said  : str
):
    """
    Asserts that a large fetch with no terminal to ask at exits 1 naming
    `--yes`, and that `--yes` fetches without asking.
    """
    large.attached = False
    result         = invoke("fetch", "swot", *given)

    assert (large.asked, result.code) == ([], code)
    assert said in f"{result.reported} {result.unwrapped}"


@mark.usefixtures("listing")
def test_a_fetch_into_a_synced_folder_is_refused(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a fetch whose data root a file provider such as iCloud
    Drive syncs exits 1 before listing a pass, naming the folder and the
    attribute that leaves the data folder alone out of the sync.
    """
    monkeypatch.setattr(Store, "synced", property(lambda store: store.root.parent))
    result = invoke("fetch", "swot")

    joined = "".join(result.errors.split())

    assert result.code == 1
    assert joined.startswith(f"AfileprovidersuchasiCloudDrivesyncs{data.root.parent},")
    assert f"`xattr-wcom.apple.fileprovider.ignore#P1'{data.root}'`" in joined
    assert not (data.root / "swot").exists()


@mark.usefixtures("archive", "listing", "threaded")
def test_a_level_that_fails_to_list_leaves_the_other_fetched(monkeypatch: MonkeyPatch):
    """
    Asserts that `l2 l3` fetches every Level 2 pass and prints its tally
    where AVISO's catalog does not answer, then exits 1 naming the Level
    3 failure.
    """
    def unanswered(cls: type[AvisoPass], tracks: list[int]) -> list[AvisoPass]:
        """
        Fails as a connection the server resets does.
        """
        raise Unreachable("Connection reset by peer")

    monkeypatch.setattr(AvisoLogin, "saved", lambda self: ("mira", "secret"))
    monkeypatch.setattr(AvisoPass, "listed", classmethod(unanswered))
    result = invoke("fetch", "swot", "l2", "l3")

    assert result.code == 1
    assert result.unwrapped.count("Listed 2 passes") == 2
    assert result.reported == (
        "AVISO's catalog could not be read (ConnectionError), so no Level 3 Unsmoothed "
        "pass was fetched"
    )


@mark.usefixtures("data")
def test_a_fetch_of_level_3_alone_reads_no_release(
    monkeypatch : MonkeyPatch,
    release     : FakeProcess
):
    """
    Asserts that a fetch of the Level 3 passes alone never reads a release,
    since no release carries a Level 3 pass.
    """
    monkeypatch.setattr(AvisoLogin, "saved", lambda self: ("mira", "secret"))
    monkeypatch.setattr(AvisoPass, "listed", classmethod(lambda cls, tracks: []))
    invoke("fetch", "swot", "l3")

    assert not release.calls


@fixture
def release(released: Releasing) -> FakeProcess:
    """
    Answers the read of the newest release as `gh` answers for a repository
    with no published release, which a case answering otherwise stacks its
    own release over.

    Returns:
        The context answering it, whose `calls` a case reads.
    """
    return released(refused="release not found")


@mark.parametrize(
    "flags, day, line",
    [
        param([], 7, UNRELEASED, id="a week behind"),
        param(
            [],
            8,
            f"{UNRELEASED} Fetching 1 month from NOAA's CO-OPS Data API, which takes "
            "about 1 minute",
            id = "past a week behind"
        ),
        param(
            ["--refresh"],
            2,
            "Fetching 1 month from NOAA's CO-OPS Data API, which takes about 1 minute",
            id = "refresh"
        )
    ]
)
@mark.usefixtures("clone", "fetching")
def test_fetch_names_how_long_a_station_takes_past_a_week_behind_or_under_refresh(
    answering    : Answering,
    catalog      : Catalog,
    day          : int,
    flags        : list[str],
    line         : str,
    time_machine : TimeMachineFixture
):
    """
    Asserts that a fetch of a NOAA station NOAA still operates prints the
    estimate once its newest reading is more than a week old, and under
    `--refresh` whatever it holds, which also reads no release.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        catalog.series("NWLON_8418150")[0],
        ("2025-06-01 00:00", 1.0, "v")
    )
    time_machine.move_to(utc(2025, 6, day, 0, 0, 1), tick=False)

    assert invoke("fetch", "gauges", *flags, "NWLON_8418150").unwrapped == line


@mark.usefixtures("fetching")
def test_fetch_fetches_every_gauge_and_every_month_at_once(
    catalog     : Catalog,
    monkeypatch : MonkeyPatch,
    pools       : Mock
):
    """
    Asserts that the gauges fetched from the ERDDAP and the NOAA stations
    go through one pool holding a thread for each gauge, every ERDDAP fetch
    waiting for every other to start before any finishes, and the months the
    stations ask for through a second pool holding a thread for each month.
    """
    gauges = [*catalog.low_cost[KEY][:4], "NWLON_8418150", "8419317"]
    met    = Barrier(4, timeout=10)

    def fetch(series: ErddapSeries, **_) -> str:
        """
        Waits for every other gauge fetched from the ERDDAP to join this
        one.
        """
        met.wait()
        return f"Fetched {series.station}"

    monkeypatch.setattr(ErddapSeries, "fetch", fetch)

    assert invoke("fetch", "gauges", *gauges).code == 0
    assert pools.call_args_list == [call(6), call(2)]


@mark.parametrize(
    "flags, width",
    [param([], 2, id="every pass"), param(["--threads", "1"], 1, id="held")]
)
@mark.usefixtures("archive", "listing", "threaded")
def test_fetching_sends_every_pass_at_once_unless_threads_holds_the_count(
    flags : list[str],
    pools : Mock,
    width : int
):
    """
    Asserts that a fetch opens a pool for every pass each Level 2 file
    lacks, each in flight at once, unless `--threads` names how many.
    """
    assert invoke("fetch", "swot", *flags).code == 0
    assert pools.call_args_list == [call(width)] * 2


@mark.usefixtures("clone", "fetching")
def test_fetch_seeds_the_months_each_noaa_station_lacks_from_the_newest_release(
    answering : Answering,
    catalog   : Catalog,
    data      : Store,
    released  : Releasing,
    tmp_path  : Path
):
    """
    Asserts that a fetch of two NOAA stations holding nothing seeds each
    month the newest release holds for either, prints the release, how long
    ago it was published, and how many months it seeded across both, and
    then prints the estimate for the stations still more than a week behind.
    """
    stations = catalog.series("NWLON_8413320", "NWLON_8418150")
    for series in stations:
        for month in (4, 5):
            saved_levels(
                answering,
                whole_month(2025, month),
                series,
                (f"2025-0{month}-01 00:00", 1.0, "v")
            )
    tar = tarred(
        Pack.COOPS,
        *(series.directory for series in stations),
        directory = tmp_path,
        root      = data.root
    )
    for series in stations:
        rmtree(series.directory)
    released(carried={Pack.COOPS: tar})

    assert invoke("fetch", "gauges", "NWLON_8413320", "NWLON_8418150").unwrapped == (
        "Seeded 4 NOAA months from release 0.4.0, published 2 days ago Fetching 2 "
        "months from NOAA's CO-OPS Data API, which takes about 1 minute"
    )
    assert [series.ranges.held for series in stations] == [
        [whole_month(2025, 4), whole_month(2025, 5)]
    ] * 2


@mark.usefixtures("fetching")
def test_fetch_under_refresh_reads_no_release(release: FakeProcess):
    """
    Asserts that a fetch under `--refresh` seeds nothing and reads no
    release, since it asks NOAA for every month again.
    """
    invoke("fetch", "gauges", "--refresh", "NWLON_8418150")

    assert not release.calls


@mark.usefixtures("listing", "threaded")
def test_fetching_seeds_each_absent_pass_the_newest_release_holds(
    archive  : Archive,
    data     : Store,
    granules : list[Granule],
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that a fetch lacking a pass of either Level 2 file that began
    before the newest release was published moves in the part that file's
    tar holds of it, prints the release, how long ago it was published, and
    how many passes of each file it seeded, and downloads nothing.
    """
    invoke("fetch", "swot")
    subsets = Subset.packed()
    released(
        carried = {
            subset.pack: tarred(
                subset.pack,
                subset.directory,
                directory = tmp_path,
                root      = data.root
            )
            for subset in subsets
        }
    )

    for subset in subsets:
        (subset.directory / kin(granules[1], subset.variant).name).unlink()

    archive.asked.clear()

    assert invoke("fetch", "swot").unwrapped.startswith(
        "Seeded 1 Level 2 Expert pass from release 0.4.0, published 2 days ago "
        "Seeded 1 Level 2 Unsmoothed pass from release 0.4.0, published 2 days ago "
        "Listed 2 passes"
    )
    assert archive.asked == []


@mark.usefixtures("clone", "fetching")
def test_fetch_downloads_nothing_for_a_station_newer_than_the_release(
    answering    : Answering,
    catalog      : Catalog,
    released     : Releasing,
    time_machine : TimeMachineFixture
):
    """
    Asserts that a fetch of a NOAA station whose newest reading follows the
    instant the newest release was published downloads no tar and prints no
    seed line, the station also sitting within a week of now.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        catalog.series("NWLON_8418150")[0],
        ("2025-06-01 00:00", 1.0, "v")
    )
    time_machine.move_to(utc(2025, 6, 3), tick=False)
    process = released(days=5)

    assert invoke("fetch", "gauges", "NWLON_8418150").unwrapped == ""
    assert [command[:3] for command in process.calls] == [["gh", "release", "view"]]


@mark.usefixtures("listing", "threaded")
def test_fetching_passes_newer_than_the_release_downloads_them_from_the_archive(
    archive  : Archive,
    granules : list[Granule],
    released : Releasing
):
    """
    Asserts that a fetch whose absent passes all began after the newest
    release was published takes nothing from the release and prints no
    seed line, downloading every pass of both Level 2 files from PO.DAAC's
    archive.
    """
    released(days=1000)

    assert invoke("fetch", "swot").unwrapped.startswith("Listed 2 passes")
    assert sorted(archive.asked) == sorted(
        kin(granule, variant).name
        for granule in granules
        for variant in (Variant.EXPERT, Variant.UNSMOOTHED)
    )


@mark.usefixtures("fetching")
def test_fetching_the_erddap_gauges_alone_reads_no_release(release: FakeProcess):
    """
    Asserts that a fetch naming only gauges the NERACOOS ERDDAP serves seeds
    nothing and reads no release, since those gauges stay out of the seed.
    """
    invoke("fetch", "gauges", "Hohonu_tide_Bath_ME", "USGS_tide_Saco_ME")

    assert not release.calls
