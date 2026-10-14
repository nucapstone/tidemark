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
from concurrent.futures import ThreadPoolExecutor
from dataclasses        import dataclass, field
from importlib          import import_module
from polars             import read_parquet
from pyarrow            import ArrowInvalid
from pytest             import CaptureFixture, MonkeyPatch, fixture, mark
from requests           import ConnectionError as Unreachable, HTTPError
from rich.progress      import Progress
from rich.prompt        import Confirm
from threading          import Barrier
from types              import SimpleNamespace
from unittest.mock      import MagicMock

from tidemark.credentials.logins import AvisoLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.frames      import KEY
from tidemark.gauges.series      import Series
from tidemark.pipeline.config    import Variant
from tidemark.storage.store      import Store
from tidemark.swot.aviso         import AvisoPass
from tidemark.swot.schemas       import Granule, Listing

type Asked     = tuple[str, bool]
type Searching = Callable[..., None]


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


@mark.usefixtures("listing", "threaded")
def test_fetching_counts_passes_in_its_progress_bar(
    archive     : Archive,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the progress bar of each file a fetch keeps counts toward
    the passes it requests rather than their bytes, so a rerun counts toward
    only the passes still missing, here the Expert pass that failed.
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

    assert totals == [2, 2, 1, 0]


@mark.usefixtures("archive", "listing")
def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    data     : Store,
    granules : list[Granule]
):
    """
    Asserts that a first fetch downloads both passes into the directory of
    the Expert file and then into that of the Unsmoothed file, within the
    reach each takes, and writes each file's samples beside its passes,
    where each Unsmoothed sample carries the corrections of the Expert
    sample nearest it.
    """
    result   = invoke("fetch", "swot")
    lines    = result.unwrapped.split(" Listed ")
    swot     = data.root / "swot" / "SWOT_L2_LR_SSH_D"
    expert   = read_parquet(swot / "Expert" / "samples.parquet")
    smoothed = read_parquet(swot / "Unsmoothed" / "samples.parquet")

    assert result.code == 0
    assert lines[0].startswith(
        "Listed 2 passes over the box around every gauge's 50 km reach, "
        "fetching 2 and keeping 0 from an earlier fetch, where 0 hold no "
        "sample within reach, and wrote 12 samples to"
    )
    assert lines[1].startswith(
        "2 passes over the box around every gauge's 10 km reach, fetching 2 and "
        "keeping 0 from an earlier fetch, where 0 hold no sample within reach, and "
        "wrote 20 samples to"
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
        "box around every gauge's 10 km reach"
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
        "Level 2 Expert: 2 passes, about 0.0 GB, at least 0:00:11 at 64 requests at "
        "once Level 2 Unsmoothed: 2 passes, about 0.0 GB, at least 0:00:25 at 64 "
        f"requests at once Fetch about 0.0 GB over at least 0.0 hours into {data.root}?"
    )
    assert not list(data.root.rglob("*.nc"))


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
    attribute that leaves it out of the sync.
    """
    monkeypatch.setattr(Store, "synced", property(lambda store: store.root.parent))
    result = invoke("fetch", "swot")

    joined = "".join(result.errors.split())

    assert result.code == 1
    assert joined.startswith(f"AfileprovidersuchasiCloudDrivesyncs{data.root.parent},")
    assert f"`xattr-wcom.apple.fileprovider.ignore#P1'{data.root.parent}'`" in joined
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
