"""
Pins the `tidemark fetch` commands, covering which gauges `gauges` fetches,
the flags it passes each one, how many it fetches at once, and what it
prints for each, the passes `swot` lists, downloads, and keeps, the login
it reads or asks for and the table it writes, and the names and the answers
each refuses.
"""

from collections.abc        import Callable, Iterable
from common.cli             import account, invoke
from common.granules        import Archive, Service, listed
from concurrent.futures     import ThreadPoolExecutor
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from importlib              import import_module
from pyarrow                import ArrowInvalid
from pytest                 import CaptureFixture, MonkeyPatch, fixture, mark
from requests               import HTTPError
from rich.progress          import Progress
from threading              import Barrier
from types import SimpleNamespace

from tidemark.cli.login      import Login, Strategy
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY
from tidemark.gauges.series  import Series
from tidemark.storage.store  import Store
from tidemark.swot.schemas   import Granule, Listing

type Asked = tuple[str, bool]


@fixture
def archive(
    archive   : Archive,
    data      : Store,
    supplying : Callable[[Callable[..., Login]], None]
) -> Archive:
    """
    Takes the stand-in for PO.DAAC's archive and points every source of a
    login at a login Earthdata accepts, with every fetch landing under the
    test's own data root.
    """
    supplying(lambda strategy: account(token="token"))

    return archive


@fixture
def fetching(monkeypatch: MonkeyPatch) -> list[Asked]:
    """
    Stands in for each series' fetch, so the command runs without a request
    reaching the ERDDAP.

    Returns:
        The station and the refresh each fetch was given, in the order the
        fetches ran.
    """
    asked: list[Asked] = []

    def fetch(series: Series, *, refresh: bool) -> str:
        """
        Records what `series` was fetched with and returns the line a fetch
        of it prints.
        """
        asked.append((series.station, refresh))
        return f"Fetched {series.station}"

    monkeypatch.setattr(Series, "fetch", fetch)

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
    monkeypatch : MonkeyPatch
) -> Callable[..., None]:
    """
    Answers the search with the passes given, the two in `granules` unless
    a case names others, so no case reaches Earthdata, with every fetch
    landing under the test's own data root.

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
            classmethod(lambda cls, subset: cls(found))
        )

    answer()

    return answer


@fixture
def supplying(monkeypatch: MonkeyPatch) -> Callable[[Callable[..., Login]], None]:
    """
    Points the login each source supplies at a stand-in for
    `earthaccess.login`, reached through the module `tidemark.cli.login`
    names, since the package's own `login` attribute is the command.

    Returns:
        A function taking the stand-in.
    """
    def point(answer: Callable[..., Login]):
        """
        Makes every source answer the way `answer` does.
        """
        monkeypatch.setattr(import_module("tidemark.cli.login"), "authenticate", answer)

    return point


def test_fetch_fetches_each_named_gauge_and_prints_its_line_in_turn(
    capsys   : CaptureFixture,
    fetching : list[Asked]
):
    """
    Asserts that each gauge named on the command line is fetched once,
    however often it is named, with the refresh the flag gives, and that the
    line each fetch returns is printed in the order the gauges were first
    named.
    """
    result = invoke(
        "fetch",
        "gauges",
        "USGS_tide_Saco_ME",
        "Hohonu_tide_Bath_ME",
        "USGS_tide_Saco_ME",
        "--refresh"
    )

    assert result.code == 0
    assert capsys.readouterr().out.splitlines() == [
        "Fetched USGS_tide_Saco_ME", "Fetched Hohonu_tide_Bath_ME"
    ]
    assert sorted(fetching) == [
        ("Hohonu_tide_Bath_ME", True),
        ("USGS_tide_Saco_ME", True)
    ]


def test_fetch_fetches_two_gauges_at_a_time(monkeypatch: MonkeyPatch):
    """
    Asserts that the gauges are fetched through a pool of two workers, and
    that two fetches run at once, each waiting for the other to start before
    either finishes.
    """
    sizes  = []
    paired = Barrier(2, timeout=10)

    class Pool(ThreadPoolExecutor):
        """
        A pool recording how many workers it was opened with.
        """

        def __init__(self, max_workers: int):
            """
            Records `max_workers` and opens the pool.
            """
            sizes.append(max_workers)
            super().__init__(max_workers)

    def fetch(series: Series, **_) -> str:
        """
        Waits for a second fetch to join this one.
        """
        paired.wait()
        return f"Fetched {series.station}"

    monkeypatch.setattr(import_module("tidemark.cli.fetch"), "ThreadPoolExecutor", Pool)
    monkeypatch.setattr(Series, "fetch", fetch)

    assert invoke("fetch", "gauges", *Catalog.shipped().erddap[KEY][:4]).code == 0
    assert sizes == [2]


@mark.parametrize(
    "failure",
    [
        ArrowInvalid("Parquet magic bytes not found in footer"),
        HTTPError("502 Server Error: Bad Gateway")
    ],
    ids = ["not parquet", "refused"]
)
def test_fetch_names_a_gauge_that_failed_and_fetches_every_other(
    capsys      : CaptureFixture,
    failure     : Exception,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a gauge whose fetch the server refused, or answered with
    a file that is not Parquet, is named on a line of its own while every
    gauge after it is still fetched and printed, and that the command then
    exits 1.
    """
    def fetch(series: Series, *, refresh: bool) -> str:
        """
        Fails the Saco gauge and fetches any other.
        """
        if series.station == "USGS_tide_Saco_ME":
            raise failure
        return f"Fetched {series.station}"

    monkeypatch.setattr(Series, "fetch", fetch)
    result = invoke("fetch", "gauges", "USGS_tide_Saco_ME", "Hohonu_tide_Bath_ME")

    assert result.code == 1
    assert result.reported == f"USGS_tide_Saco_ME failed to fetch: {failure}"
    assert capsys.readouterr().out.splitlines() == ["Fetched Hohonu_tide_Bath_ME"]


def test_fetch_refuses_a_gauge_the_erddap_publishes_no_series_for(
    capsys   : CaptureFixture,
    fetching : list[Asked]
):
    """
    Asserts that a name the catalog files no ERDDAP series under, a NOAA
    station among them, exits 1 naming it beside the gauges the ERDDAP does
    publish, and that nothing is fetched, not even the names it knows.
    """
    assert invoke("fetch", "gauges", "Hohonu_tide_Bath_ME", "NWLON_8418150").code == 1

    printed = capsys.readouterr().out.splitlines()

    assert printed[0] == "NWLON_8418150 has no series on the ERDDAP"
    assert printed[1].startswith("The ERDDAP publishes Greenstream_tide_ME_BKS, ")
    assert fetching == []


def test_fetch_without_a_name_fetches_every_gauge_the_erddap_publishes_whole(
    fetching: list[Asked]
):
    """
    Asserts that naming no gauge fetches every gauge whose series the
    NERACOOS ERDDAP publishes, each from its first reading and without
    a refresh.
    """
    invoke("fetch", "gauges")

    assert sorted(fetching) == [
        (station, False) for station in sorted(Catalog.shipped().erddap[KEY])
    ]


def test_fetching_again_downloads_only_the_passes_that_failed(
    archive  : Archive,
    granules : list[Granule],
    listing  : Callable[..., None]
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


def test_fetching_again_keeps_every_pass_without_logging_in(
    archive   : Archive,
    listing   : Callable[..., None],
    supplying : Callable[[Callable[..., Login]], None]
):
    """
    Asserts that a second fetch downloads nothing and reads no login, since
    every listed pass is already present.
    """
    invoke("fetch", "swot")
    supplying(unavailable)

    result = invoke("fetch", "swot")

    assert result.code == 0
    assert (
        "fetching 0 and keeping 2 from an earlier fetch, where 0 hold no sample "
        "within reach, and wrote 12 samples"
    ) in result.unwrapped


def test_fetching_asks_for_a_login_at_a_terminal_where_none_is_saved(
    archive     : Archive,
    listing     : Callable[..., None],
    monkeypatch : MonkeyPatch,
    supplying   : Callable[[Callable[..., Login]], None]
):
    """
    Asserts that a fetch run at a terminal with no login saved opens the
    prompt `tidemark login` opens, prints the line that command prints, and
    goes on to download every pass.
    """
    supplying(unavailable)
    command = import_module("tidemark.cli.login")
    monkeypatch.setattr(command, "stdin", SimpleNamespace(isatty=lambda: True))
    monkeypatch.setattr(
        command,
        "login",
        lambda: "Logged in to NASA Earthdata as someone"
    )

    result = invoke("fetch", "swot")

    assert result.code == 0
    assert result.unwrapped.startswith(
        "Logged in to NASA Earthdata as someone Listed 2"
    )


def test_fetching_at_a_terminal_stops_on_a_login_earthdata_rejects(
    archive     : Archive,
    listing     : Callable[..., None],
    monkeypatch : MonkeyPatch,
    supplying   : Callable[[Callable[..., Login]], None]
):
    """
    Asserts that a fetch run at a terminal with no login saved exits 1,
    downloading nothing and adding no message to the one the prompt printed,
    where the prompt `tidemark login` opens ends on a login Earthdata
    rejects.
    """
    supplying(unavailable)
    command = import_module("tidemark.cli.login")
    monkeypatch.setattr(command, "stdin", SimpleNamespace(isatty=lambda: True))
    monkeypatch.setattr(command, "login", lambda: 1)

    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == ""
    assert archive.asked == []


def test_fetching_counts_a_pass_holding_no_sample_within_reach(
    archive  : Archive,
    granules : list[Granule],
    listing  : Callable[..., None]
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


def test_fetching_counts_passes_in_its_progress_bar(
    archive     : Archive,
    granules    : list[Granule],
    listing     : Callable[..., None],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the progress bar of a fetch counts toward the passes it
    requests rather than their bytes, so a rerun counts toward only the
    passes still missing.
    """
    totals  = []
    tracked = Progress.track

    def track(self: Progress, sequence: Iterable, **given: object) -> Iterable:
        """
        Records the total the bar counts toward before counting it.
        """
        totals.append(given["total"])

        return tracked(self, sequence, **given)

    monkeypatch.setattr(Progress, "track", track)
    archive.failing = {granules[1].name}
    invoke("fetch", "swot")
    archive.failing.clear()
    invoke("fetch", "swot")

    assert totals == [2, 1]


def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    archive  : Archive,
    data     : Store,
    granules : list[Granule],
    listing  : Callable[..., None]
):
    """
    Asserts that a first fetch downloads both passes into the directory of
    the Expert file and writes their samples beside them.
    """
    result  = invoke("fetch", "swot")
    fetched = data.root / "swot" / "SWOT_L2_LR_SSH_D" / "Expert"

    assert result.code == 0
    assert result.unwrapped.startswith(
        "Listed 2 passes over the box around every gauge's 50 km reach, "
        "fetching 2 and keeping 0 from an earlier fetch, where 0 hold no "
        "sample within reach, and wrote 12 samples to"
    )
    assert sorted(path.name for path in fetched.iterdir()) == [
        *sorted(granule.name for granule in granules),
        "manifest.json", "samples.parquet"
    ]


def test_fetching_refuses_a_login_earthdata_rejects(
    listing   : Callable[..., None],
    supplying : Callable[[Callable[..., Login]], None]
):
    """
    Asserts that a saved login Earthdata rejects ends the fetch with one
    line carrying what Earthdata answered.
    """
    def rejected(strategy: Strategy):
        """
        Stands in for Earthdata turning the saved login down.
        """
        raise LoginAttemptFailure(
            "Authentication with Earthdata Login failed with:\ninvalid_credentials"
        )

    supplying(rejected)
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the saved login (invalid_credentials), so nothing was "
        "downloaded."
    )


def test_fetching_refuses_when_earthdata_lists_no_pass(
    data    : Store,
    listing : Callable[..., None]
):
    """
    Asserts that a search listing no pass over the box around the gauges
    writes nothing and exits 1, naming the reach.
    """
    listing([])
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported.startswith("NASA Earthdata lists no SWOT pass over the box")
    assert not (data.root / "swot").exists()


def test_fetching_refuses_when_every_download_fails(
    archive  : Archive,
    data     : Store,
    granules : list[Granule],
    listing  : Callable[..., None]
):
    """
    Asserts that a fetch left holding no pass at all writes no table and
    exits 1.
    """
    archive.failing = {granule.name for granule in granules}
    result          = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported == "Every one of the 2 passes listed failed to fetch"
    assert not list(data.root.rglob("samples.parquet"))


def test_fetching_refuses_without_a_saved_login_where_no_terminal_can_answer(
    listing   : Callable[..., None],
    supplying : Callable[[Callable[..., Login]], None]
):
    """
    Asserts that a fetch with passes to download, no login saved, and no
    terminal to type one at exits 1 naming the task that saves one.
    """
    supplying(unavailable)
    result = invoke("fetch", "swot")

    assert result.code == 1
    assert result.reported.startswith(
        "No NASA Earthdata login is saved, so nothing was downloaded. Run `mise run "
        "data:login`"
    )


def test_fetching_requests_the_lines_of_each_pass_the_opendap_service_serves(
    archive : Archive,
    listing : Callable[..., None],
    service : Service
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


def unavailable(strategy: Strategy):
    """
    Stands in for a login source that is not set.

    Raises:
        LoginStrategyUnavailable: Always, as `earthaccess` raises it for a
                                  source it finds nothing in.
    """
    raise LoginStrategyUnavailable(strategy)
