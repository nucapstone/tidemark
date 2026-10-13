"""
Defines the fixtures two or more test folders share, each described where it
is defined.

The autouse `isolated` and `environment` fixtures isolate the whole run and
then every test from the machine running it, the collection hook lets a test
open a network connection only when it carries the `network` mark, and the
worker hook runs a call naming the paths it tests in one process.
"""

from collections.abc    import Iterator
from common.audit       import Copy
from common.clones      import RecordedRun, cloned
from common.credentials import Machine, Signing, account, stored, unavailable, upcoming
from common.docs        import StaleRegion
from common.granules    import Archive, Service
from common.releases    import Shelf
from common.series      import Held, saved_levels, utc, whole_month
from common.services    import Answered, Answering, Recorded, coops_means
from common.tasks       import ManifestWriter
from datetime           import datetime
from earthaccess.auth   import netrc_path
from functools          import partial
from netrc              import netrc
from pathlib            import Path
from pydantic           import BaseModel
from pydantic_core      import to_json
from pytest             import Config, FixtureRequest, Item, MonkeyPatch, TempPathFactory, fixture, mark
from pytest_subprocess  import FakeProcess
from syrupy.assertion   import SnapshotAssertion
from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode
from tempfile      import mkdtemp
from time_machine  import TimeMachineFixture
from types         import SimpleNamespace
from unittest.mock import MagicMock, patch

from tidemark.citations.schemas   import Bibliography
from tidemark.credentials         import logins
from tidemark.credentials.prompts import Entered
from tidemark.docs.inventory      import Outputs
from tidemark.docs.outputs        import Output, Region
from tidemark.gauges              import snapshot as seeds
from tidemark.gauges.catalog      import Catalog
from tidemark.gauges.schemas      import CoopsLevels
from tidemark.gauges.series       import CoopsSeries
from tidemark.storage.store       import Store
from tidemark.swot                import schemas
from tidemark.swot.schedule       import Schedule
from tidemark.swot.schemas        import OpendapPass


class PlainFile(SingleFileSnapshotExtension):
    """
    Writes each snapshot as a plain text file at
    `fixtures/<module>/<test>.txt` beside the tests that read it, the
    `fixtures` directory named by the `--snapshot-dirname` option in
    `[tool.pytest]`.
    """

    _write_mode    = WriteMode.TEXT
    file_extension = "txt"


class Withheld(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The shell variables `withhold` clears for the whole run and again before
    every test, any of which would let the machine running the suite change
    a result, grouped by what the variables in each group hold.
    """

    console: tuple[str, ...] = (
        "CLICOLOR", "COLORTERM", "COLUMNS", "FORCE_COLOR",
        "LINES", "NO_COLOR", "TTY_COMPATIBLE", "TTY_INTERACTIVE"
    )
    """
    The variables that set whether a console prints color and how many
    colors it uses, how wide and how tall it lays out what it prints, and
    whether it treats its stream as an interactive terminal.
    """

    directories: tuple[str, ...] = (
        "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"
    )
    """
    The variables naming the directories where a tool keeps its
    configuration, data, and state, which the XDG convention defines.
    """

    github: tuple[str, ...] = ("GH_CONFIG_DIR", "GH_TOKEN", "GITHUB_TOKEN")
    """
    The variables holding a GitHub token, which a seed or a publish tries
    before the logins `gh` keeps, and `GH_CONFIG_DIR`, which names
    the directory `gh` keeps them in.
    """

    login: tuple[str, ...] = (
        "EARTHDATA_PASSWORD", "EARTHDATA_TOKEN", "EARTHDATA_USERNAME", "NETRC"
    )
    """
    The variables holding a NASA Earthdata login, and `NETRC`, which names
    the file `earthaccess` reads a saved login from.
    """

    prompts: tuple[str, ...] = ("CI", "MISE_YES")
    """
    The variables that answer yes to every confirmation prompt mise raises
    before a task, meaning `MISE_YES`, which `jdx/mise-action` sets on the
    runner, and `CI`, which every GitHub Actions runner sets and mise reads
    the same way.
    """

    workflow: tuple[str, ...] = (
        "COMMIT", "GITHUB_ACTIONS", "GITHUB_HEAD_REF",
        "GITHUB_OUTPUT", "GITHUB_STEP_SUMMARY"
    )
    """
    The variables a GitHub Actions workflow run carries, meaning the
    `COMMIT` a workflow here sets in its own `env` to name the commit it
    reports on, and the ones the runner sets to tell a lint task it runs on
    a runner, to name the branch a pull request merges from, and to name the
    files it collects a workflow step's outputs and the workflow run's
    summary page from.
    """

    @property
    def names(self) -> list[str]:
        """
        Lists every variable the groups hold.
        """
        return [name for _, held in self for name in held]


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


@fixture
def answering(monkeypatch: MonkeyPatch) -> Answering:
    """
    Answers a record's requests without any of them reaching a service,
    undone when the test ends so no patch reaches the next one.

    Returns:
        A function pointing a record's session at a stand-in that returns
        each response given and records every call.
    """
    def point(record: type[BaseModel], *answers: Answered) -> Recorded:
        """
        Points `record`'s session at a stand-in answering with `answers`.
        """
        session = Recorded.answering(*answers)
        monkeypatch.setattr(record, "connection", classmethod(lambda cls: session))

        return session

    return point


@fixture
def archive(monkeypatch: MonkeyPatch) -> Archive:
    """
    Points every download at a stand-in for PO.DAAC's archive, which a case
    sets to fail a file by naming it in `failing`, to write one no NetCDF
    reader opens by naming it in `broken`, and to move one far from every
    gauge by naming it in `remote`.
    """
    stand_in = Archive()
    monkeypatch.setattr(schemas, "download", stand_in)

    return stand_in


@fixture
def audited(monkeypatch: MonkeyPatch, pytestconfig: Config, tmp_path: Path) -> Copy:
    """
    Copies into `tmp_path` every file the audit's checks read apart from
    the pages `docs:render` writes, then trusts that directory for mise and
    enters it. A check the case runs builds its `Tree` from that copy, which
    the case edits first, and a task test runs its task there, so a file the
    task writes lands in the copy.
    """
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(tmp_path))

    return Copy.made(pytestconfig.rootpath, tmp_path)


@fixture(scope="session")
def catalog() -> Catalog:
    """
    Reads the station table the package ships once for every case that only
    reads it, which a case rebuilding the table through `shipped` leaves as
    it is.
    """
    return Catalog.shipped()


@fixture
def authenticate() -> Iterator[MagicMock]:
    """
    Replaces the `authenticate` function `tidemark.credentials.logins`
    imports from `earthaccess` with a mock built from its signature, and
    yields the mock, whose return values a test sets and whose calls a test
    reads.
    """
    with patch.object(logins, "authenticate", autospec=True) as mock:
        yield mock


@fixture
def clone(data: Store, pytestconfig: Config) -> Store:
    """
    Makes the directory above `data` a git clone through `cloned`, beside
    the repository's own `.gitignore`, so a recorded run reads its revision
    from a clone of its own.

    Returns:
        `data`, whose repository is now that clone.
    """
    cloned(data.root.parent, pytestconfig.rootpath / ".gitignore")

    return data


@fixture
def data(monkeypatch: MonkeyPatch, tmp_path: Path) -> Store:
    """
    Roots a `Store` at `tmp_path`, so a test fills a data root of its own.

    Returns:
        That store, with `Store.repository` pointed at the same place.
    """
    (tmp_path / "data").mkdir()
    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: tmp_path))

    return Store()


@fixture(autouse=True)
def environment(isolated: Path, monkeypatch: MonkeyPatch):
    """
    Isolates each test from the machine running it through `withhold`, in a
    home, a ledger, and a scratch directory of its own under `isolated`, on
    top of the variables `isolated` sets for the whole run.
    """
    withhold(monkeypatch, isolated)


@fixture
def frozen(time_machine: TimeMachineFixture) -> datetime:
    """
    Pins the instant every fetch runs at to 13:45 UTC on 2025-06-10, after
    every reading a case saves and less than 30 days after the readings
    `erddap_readings` builds, so two fetches land in the same second.
    """
    instant = utc(2025, 6, 10, 13, 45)
    time_machine.move_to(instant, tick=False)

    return instant


@fixture
def held(
    answering : Answering,
    catalog   : Catalog,
    clone     : Store,
    frozen    : datetime
) -> Held:
    """
    Saves one reading of each month `months` names, in 2025, for Bar Harbor
    and for Portland, with the monthly means each save records, at the
    instant `frozen` pins.

    Returns:
        A function saving those months and returning both stations.
    """
    def hold(*months: int) -> list[CoopsSeries]:
        """
        Saves the months `months` names at both stations.
        """
        stations = catalog.series("NWLON_8413320", "NWLON_8418150")

        for series in stations:
            for month in months:
                saved_levels(
                    answering,
                    whole_month(2025, month),
                    series,
                    (f"2025-{month:02}-01 00:00", 1.0, "v")
                )
            answering(
                CoopsLevels,
                coops_means(*((2025, month, 1.0) for month in months))
            )
            series.record()

        return stations

    return hold


@fixture(autouse=True, scope="session")
def isolated(tmp_path_factory: TempPathFactory) -> Iterator[Path]:
    """
    Isolates the whole run from the machine running it before any fixture
    built once for a module or for the run starts, through `withhold`, and
    makes the directory, once per worker, that `environment` makes each
    test's own home, ledger, and scratch directories in, outside every
    test's `tmp_path`.

    Sets `TERM` to `dumb`, which stops a console writing to a real terminal
    from choosing a color system.

    mise reads a configuration file out of every directory above the one
    it runs in, as well as the files under `HOME`. Moving `HOME` therefore
    leaves the developer's own configuration sitting above the checkout as
    an ordinary ancestor rather than as the global files, and mise stops
    on it as one it has never been told to trust. The two `MISE_` variables
    name that directory, whose `config.toml` and each file under `conf.d/`
    mise skips by prefix, and this checkout as one to trust, so a fixture or
    a test can read the task listing.
    """
    root    = tmp_path_factory.mktemp("isolated")
    settled = Path.home() / ".config" / "mise"

    with MonkeyPatch.context() as patch:
        withhold(patch, root)
        patch.setenv("MISE_IGNORED_CONFIG_PATHS", str(settled))
        patch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(Path(__file__).parent.parent))
        patch.setenv("TERM", "dumb")
        yield root


@fixture
def machine() -> Machine:
    """
    Writes an entry for another service into `~/.netrc` and returns a reader
    for it, so a test asserts that a login left that entry alone.
    """
    stored("github.com", "someone", "elsewhere")

    return lambda: netrc(netrc_path()).hosts["github.com"]


@fixture
def manifest(monkeypatch: MonkeyPatch, tmp_path: Path) -> ManifestWriter:
    """
    Enters `tmp_path` as the working directory, so a case reads a manifest
    of its own in place of the repository's.

    Returns:
        A writer putting the TOML text it is given into `pyproject.toml`
        there.
    """
    monkeypatch.chdir(tmp_path)

    return partial(Path("pyproject.toml").write_text, encoding="utf-8")


@fixture(scope="session")
def outputs() -> tuple[Output, ...]:
    """
    Lists every file `docs:render` writes, in the order the task writes
    them, once for every case that only reads the listing.
    """
    return tuple(Outputs.shipped())


@fixture
def prompted(authenticate: MagicMock, reads: MagicMock, typed: MagicMock) -> MagicMock:
    """
    Answers the environment and the `~/.netrc` strategies with nothing and
    accepts the credential typed at the prompt, which is the path every test
    of the prompt runs, and returns the `authenticate` mock so a test reads
    the strategies it asked for.
    """
    authenticate.side_effect = [
        unavailable(),
        unavailable(),
        account(expires=upcoming(60), username="jybbs")
    ]

    return authenticate


def pytest_collection_modifyitems(items: list[Item]):
    """
    Adds pytest-socket's `enable_socket` mark to every test carrying the
    `network` mark. The `--disable-socket` option in `addopts` blocks every
    test from opening a connection, and a test carrying `enable_socket` can
    reach a live service again.
    """
    for item in items:
        if item.get_closest_marker("network"):
            item.add_marker(mark.enable_socket)


def pytest_xdist_auto_num_workers(config: Config) -> int | None:
    """
    Runs a call naming the paths it tests in one process, and leaves every
    other call on pytest-xdist's own count of one worker per core. A call
    setting `--numprocesses` to a number never reaches this hook.

    Returns:
        No workers where the paths came from the command line, and `None`
        otherwise, which hands the count to pytest-xdist's own
        implementation of the hook.
    """
    return 0 if config.args_source is Config.ArgsSource.ARGS else None


@fixture
def reads() -> Iterator[MagicMock]:
    """
    Replaces the `Auth` that `tidemark.credentials.logins` reads a written
    entry back through, and yields the mock, so a test reads the strategy
    that read-back asked for.
    """
    with patch.object(logins, "Auth") as auth:
        auth.return_value.login.return_value = account(
            expires  = upcoming(60),
            username = "jybbs"
        )

        yield auth


@fixture(scope="session")
def recorded_run(
    pytestconfig     : Config,
    tmp_path_factory : TempPathFactory
) -> RecordedRun:
    """
    Records one run of the steps the package ships in a clone of its own,
    holding one pass over the Bar Harbor gauge in two cycles a repeat period
    apart, once for the session, for every case that reads what the run
    returned or the record it left.
    """
    return RecordedRun.revisiting(
        pytestconfig.rootpath / ".gitignore",
        tmp_path_factory.mktemp("repository")
    )


@fixture(scope="session")
def references() -> Bibliography:
    """
    Reads `docs/references.bib` once for every case that only reads the
    studies it holds.
    """
    return Bibliography.shipped()


@fixture
def service(monkeypatch: MonkeyPatch) -> Service:
    """
    Points every request to PO.DAAC's OPeNDAP service at a stand-in reading
    each pass out of the whole pass `packed` builds, which a case sets to
    refuse a pass, fail it, cut its answer short or a line short, or move it
    far from every gauge by naming its stem.
    """
    stand_in = Service()
    monkeypatch.setattr(OpendapPass, "connection", staticmethod(lambda: stand_in))

    return stand_in


@fixture
def shipped(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points every read and write of `stations.parquet` at a copy inside
    `tmp_path` and returns that copy, so a test rebuilds the table without
    touching the one the package ships.
    """
    copy = Catalog.destination().copy(tmp_path / "stations.parquet")
    monkeypatch.setattr(Catalog, "destination", classmethod(lambda cls: copy))

    return copy


@fixture
def shelf(monkeypatch: MonkeyPatch) -> Shelf:
    """
    Points every read of the project's repository at a stand-in holding a
    `data` release with no snapshot, which a case fills, refuses a token at,
    or leaves with no release, and sets `GH_TOKEN` to `variable`, the token
    a seed or a publish reads the repository with first.
    """
    stand_in = Shelf()
    monkeypatch.setattr(seeds, "Github", stand_in.opened)
    monkeypatch.setenv("GH_TOKEN", "variable")

    return stand_in


@fixture
def tarred(tmp_path: Path) -> Path:
    """
    Writes a snapshot file dated 2026-10-10 into `tmp_path`, holding a few
    bytes in place of a station's months.

    Returns:
        The path of that file.
    """
    tar = tmp_path / "gauges-2026-10-10.tar"
    tar.write_bytes(b"months")

    return tar


@fixture
def snapshot(snapshot: SnapshotAssertion) -> SnapshotAssertion:
    """
    Routes every snapshot through the plain-file extension.
    """
    return snapshot.use_extension(PlainFile)


@fixture
def stale(tmp_path: Path) -> StaleRegion:
    """
    Writes a scratch page whose stations table is out of date, with prose on
    either side of the markers.

    Returns:
        A function building the stations region over that page, which
        renders the text it is given.
    """
    page = tmp_path / "stations.md"
    page.write_text(
        "before\n\n<!-- tidemark-stations -->\n\nstale\n\n"
        "<!-- /tidemark-stations -->\n\nafter\n",
        encoding = "utf-8"
    )

    return lambda rendered: Region(
        name     = "stations",
        page     = page,
        rendered = lambda: rendered
    )


@fixture
def scheduled(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points every read and write of the pass schedule's Parquet files at
    copies inside `tmp_path` and returns that directory, so a test rebuilds
    the schedule without touching the files the package ships.
    """
    for table in Schedule.model_fields:
        Schedule.destination(table).copy(tmp_path / f"{table}.parquet")

    monkeypatch.setattr(
        Schedule,
        "destination",
        classmethod(lambda cls, table: tmp_path / f"{table}.parquet")
    )

    return tmp_path


@fixture
def terminal(monkeypatch: MonkeyPatch, request: FixtureRequest):
    """
    Attaches a terminal to the standard input `tidemark.credentials.logins`
    reads, or a stream no terminal sits behind where a case names `False`
    through an indirect parameter.
    """
    monkeypatch.setattr(
        logins,
        "stdin",
        SimpleNamespace(isatty=lambda: getattr(request, "param", True))
    )


@fixture
def typed(request: FixtureRequest) -> Iterator[MagicMock]:
    """
    Replaces the prompt with a mock answering a username then a password, or
    with what a case names through an indirect parameter, and yields it, so
    a test reads how many fields were asked for.
    """
    with patch.object(
        Entered,
        "ask",
        side_effect = getattr(request, "param", ["jybbs", "secret"])
    ) as ask:
        yield ask


def withhold(patch: MonkeyPatch, root: Path):
    """
    Clears every shell variable `Withheld` lists, where the docstring
    of each group says what its variables hold, then points `HOME`,
    `HOOKS_STATE_DIR`, and `HOOKS_SCRATCH_DIR` at empty directories made
    under `root`, so a tool that falls back to `~` finds none of the
    developer's files there, nothing reads or writes the advisory ledger a
    real session keeps, and nothing sweeps the machine's own `/tmp`.
    """
    for name in Withheld().names:
        patch.delenv(name, raising=False)

    # `mkdtemp` makes each directory without reading the entries beside it.
    patch.setenv("HOOKS_SCRATCH_DIR", mkdtemp(dir=root, prefix="scratch"))
    patch.setenv("HOOKS_STATE_DIR", mkdtemp(dir=root, prefix="ledger"))
    patch.setenv("HOME", mkdtemp(dir=root, prefix="home"))
