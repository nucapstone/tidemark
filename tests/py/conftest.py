"""
Defines the fixtures two or more test folders share, each described where it
is defined.

The autouse `isolated` and `environment` fixtures isolate the whole run and
then every test from the machine running it, the autouse `paced` fixture
gives every test a pace of its own for each host, `common.isolation` holds
the variables they clear and the collection hook that lets a test open a
network connection only when it carries the `network` mark, and the worker
hook runs a call naming the paths it tests in one process.
"""

from collections.abc    import Callable, Iterator
from common.audit       import Copy
from common.clock       import NOON
from common.clones      import RecordedRun, cloned
from common.coast       import coasted
from common.credentials import Machine, account, stored, unavailable, upcoming
from common.docs        import StaleRegion
from common.granules    import Archive, Service
from common.isolation   import Withheld
from common.releases    import Releasing
from common.services    import Answering, responded
from common.tasks       import ManifestWriter
from concurrent.futures import ThreadPoolExecutor
from contextlib         import ExitStack
from earthaccess.auth   import netrc_path
from fcntl              import LOCK_EX, flock
from functools          import partial, reduce
from hashlib            import sha256
from inspect            import getattr_static
from logging            import lastResort
from loguru             import logger
from netrc              import netrc
from operator           import add
from pathlib            import Path
from pickle             import dumps, loads
from pydantic           import BaseModel
from pytest             import (
    Config, FixtureRequest, MonkeyPatch, TempPathFactory, TerminalReporter, fixture
)
from pytest_subprocess import FakeProcess
from requests          import PreparedRequest, Response
from requests.adapters import HTTPAdapter
from syrupy.assertion  import SnapshotAssertion
from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode
from tempfile      import mkdtemp
from threading     import Barrier, BrokenBarrierError
from time          import time_ns
from time_machine  import TimeMachineFixture, escape_hatch
from types         import SimpleNamespace
from unittest.mock import MagicMock, Mock, patch

from tidemark.analysis.geodesy.coast      import Coastline
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.findings   import Findings
from tidemark.analysis.network.fitted     import Accuracy
from tidemark.analysis.scores.tuning      import Tuning
from tidemark.analysis.temperature.fitted import Temperature
from tidemark.analysis.tides.fitted       import Tides
from tidemark.site.citations.licenses     import Licensing
from tidemark.site.citations.schemas      import Bibliography
from tidemark.site.docs.inventory         import Outputs
from tidemark.site.docs.outputs           import Document, Output, Region
from tidemark.site.docs.talks             import Talk
from tidemark.sources.credentials         import logins
from tidemark.sources.credentials.prompts import Entered
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.harmonics    import Harmonics
from tidemark.sources.services            import pacing
from tidemark.sources.services.pacing     import Pace
from tidemark.sources.services.schemas    import Fetched
from tidemark.sources.storage             import store
from tidemark.sources.storage.oci         import (
    ArchivedSnapshot, DataPins, OciPuller, SnapshotManifest
)
from tidemark.sources.storage.releases import Packs, Release
from tidemark.sources.storage.shipped  import Worktrees
from tidemark.sources.storage.store    import Pinned, PinnedFiles, Stamps, Store
from tidemark.sources.storage.tables   import Tables
from tidemark.sources.swot             import schemas
from tidemark.sources.swot.aviso       import AvisoPass, DerivedStamps
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schedule    import Schedule
from tidemark.sources.swot.schemas     import OpendapPass
from tidemark.tooling.cli              import fetch

pytest_plugins = ["common.isolation"]


class PlainFile(SingleFileSnapshotExtension):
    """
    Writes each snapshot as a plain text file at
    `fixtures/<module>/<test>.txt` beside the tests that read it, the
    `fixtures` directory named by the `--snapshot-dirname` option in
    `[tool.pytest]`.
    """

    _write_mode    = WriteMode.TEXT
    file_extension = "txt"


@fixture
def answering(monkeypatch: MonkeyPatch) -> Answering:
    """
    Answers a record's requests without any of them reaching a service,
    undone when the test ends so no patch reaches the next one.

    Returns:
        The stand-in pointing each record's session at the responses a test
        gives, which reads back every call each record sent.
    """
    return Answering(monkeypatch)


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
def catalogued(monkeypatch: MonkeyPatch) -> MagicMock:
    """
    Stands in for AVISO's catalog listing, which lists no pass until a case
    sets the passes it lists through `return_value` or the error it raises
    through `side_effect`, so no case reaches the THREDDS server.
    """
    listed = MagicMock(return_value=[])
    monkeypatch.setattr(AvisoPass, "listed", listed)

    return listed


@fixture
def authenticate() -> Iterator[MagicMock]:
    """
    Replaces the `authenticate` function
    `tidemark.sources.credentials.logins` imports from `earthaccess` with a
    mock built from its signature, and yields the mock, whose return values
    a test sets and whose calls a test reads.
    """
    with patch.object(logins, "authenticate", autospec=True) as mock:
        yield mock


@fixture
def clone(committed: Path, data: Store) -> Store:
    """
    Makes the directory above `data` a git clone by copying in each file of
    the clone `committed` made of the same layout that `data` did not lay
    out, so a recorded run reads its revision from a clone of its own.

    Returns:
        `data`, whose repository is now that clone.
    """
    for path in committed.iterdir():
        if not (data.root.parent / path.name).exists():
            path.copy_into(data.root.parent)

    return data


@fixture(scope="session")
def committed(pytestconfig: Config, tmp_path_factory: TempPathFactory) -> Path:
    """
    Lays out the files `data` gives each test and makes them a git clone
    through `cloned`, once for the session, which `clone` copies into each
    test's own directory.
    """
    root = tmp_path_factory.mktemp("committed")
    rooted(pytestconfig.rootpath, root)
    cloned(root, pytestconfig.rootpath / ".gitignore")

    return root


@fixture
def data(monkeypatch: MonkeyPatch, pytestconfig: Config, tmp_path: Path) -> Store:
    """
    Roots a `Store` at `tmp_path`, so a test fills a data root of its
    own, beside a link to the repository's `references.bib`, which a tar's
    credits read their citations from, and to `licenses.toml` and the
    license texts it names, which they read their notices from.

    Returns:
        That store, with `Store.repository` pointed at the same place.
    """
    rooted(pytestconfig.rootpath, tmp_path)
    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: tmp_path))

    return Store()


@fixture
def talk(data: Store, fp: FakeProcess) -> Talk:
    """
    Lays out the 1.0 talk in the package of the test's own repository, its
    page, the package's Vite configuration, and the Vite command each a file
    of one line, so a test builds and serves it through `fp`, which lets the
    `git hash-object` that reads the talk's files run.
    """
    fp.allow_unregistered(True)
    talk = Talk(name="1.0")

    for path in (talk.folder / "index.html", talk.configuration, talk.vite):
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(f"{path.name}\n", encoding="utf-8")

    return talk


@fixture
def dated(time_machine: TimeMachineFixture):
    """
    Holds the clock at `NOON`, which the token expiries `upcoming` builds
    and the release dates `viewed` writes count from.
    """
    time_machine.move_to(NOON, tick=False)


@fixture(autouse=True)
def environment(isolated: Path, monkeypatch: MonkeyPatch):
    """
    Isolates each test from the machine running it through `withhold`, in
    a home, a ledger, and a scratch directory of its own under `isolated`,
    on top of the variables `isolated` sets for the whole run. Keeps the
    stamps a fingerprint writes and the pins a check keeps in a directory of
    the test's own there rather than under the checkout's `.cache/stamps/`
    and `.cache/pins/`, and puts back Python's handler of last resort,
    which `route` replaces for the whole process wherever a command opens
    its screen.
    """
    withhold(monkeypatch, isolated)
    stamps       = Path(mkdtemp(dir=isolated, prefix="stamps"))
    derived      = Path(mkdtemp(dir=isolated, prefix="derived"))
    pins         = Path(mkdtemp(dir=isolated, prefix="pins"))
    kept         = Stamps.path
    kept_derived = DerivedStamps.path
    monkeypatch.setattr(
        Stamps,
        "path",
        staticmethod(lambda directory: stamps / kept(directory).name)
    )
    monkeypatch.setattr(
        DerivedStamps,
        "path",
        staticmethod(lambda directory: derived / kept_derived(directory).name)
    )
    monkeypatch.setattr(
        PinnedFiles,
        "path",
        staticmethod(lambda name: pins / f"{name}.json")
    )
    monkeypatch.setattr("logging.lastResort", lastResort)


@fixture
def gathered(monkeypatch: MonkeyPatch) -> Callable[[int, str, type], None]:
    """
    Wraps the method `name` of `owner` so each call waits until `calls`
    calls of it have started before it runs, failing the test with a line
    naming the method where they run one after another.
    """

    def gather(calls: int, name: str, owner: type):
        """
        Holds each call of `owner.name` at a barrier sized to `calls`.
        """
        # `timeout=10` is 100 times the 0.10 s the slower seed test takes whole.
        together = Barrier(calls, timeout=10)
        declared = getattr_static(owner, name)
        method   = getattr(owner, name)

        def waiting(*arguments: object) -> object:
            """
            Runs `method` once every call has reached the barrier.
            """
            try:
                together.wait()
            except BrokenBarrierError:
                raise AssertionError(
                    f"{owner.__name__}.{name} ran fewer than {calls} calls at once"
                ) from None

            return method(*arguments)

        monkeypatch.setattr(
            owner,
            name,
            staticmethod(waiting) if isinstance(declared, staticmethod) else waiting
        )

    return gather


@fixture(autouse=True, scope="session")
def isolated(tmp_path_factory: TempPathFactory) -> Iterator[Path]:
    """
    Isolates the whole run from the machine running it before any fixture
    built once for a module or for the run starts, through `withhold`, and
    makes the directory, once per worker, that `environment` makes each
    test's own home, ledger, and scratch directories in, outside every
    test's `tmp_path`.

    Sets `TERM` to `dumb`, which stops a console writing to a real terminal
    from choosing a color system, and `COLUMNS` to `80`, so a console lays
    its lines out at one width whatever terminal the run starts in.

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
        patch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(Path(__file__).parents[2]))
        patch.setenv("COLUMNS", "80")
        patch.setenv("TERM", "dumb")
        yield root


@fixture
def logged(request: FixtureRequest) -> Iterator[list[str]]:
    """
    Points loguru at a list for the test alone, from its debug level up,
    through a queue a worker process writes to as well where a case passes
    `True`, and leaves no place to write once the test ends.

    Yields:
        Each line loguru writes, its message alone, carrying the record it
        was written from.
    """
    lines: list[str] = []
    logger.remove()
    logger.add(
        lines.append,
        enqueue = getattr(request, "param", False),
        format  = "{message}",
        level   = "DEBUG"
    )

    yield lines

    logger.remove()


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
def outputs(tmp_path_factory: TempPathFactory) -> tuple[Output, ...]:
    """
    Lists every file `docs:render` writes, in the order the task writes
    them, once for every case that only reads the listing, over a samples
    folder holding no file, as a clone holds before its first fetch, then
    points `Store.repository` at an empty directory and evaluates each
    `Document.kept` predicate while patched so lazy checks stay isolated
    whatever the machine's store holds.
    """
    empty = tmp_path_factory.mktemp("outputs")

    with MonkeyPatch.context() as patch:
        patch.setattr(Samples, "tables", property(lambda _: []))
        shipped = tuple(Outputs.shipped())
        patch.setattr(Store, "repository", classmethod(lambda cls: empty))

        for output in shipped:
            if isinstance(output, Document) and output.kept:
                output.kept()

        return shipped


@fixture(autouse=True)
def paced(monkeypatch: MonkeyPatch):
    """
    Gives every test a pace of its own for each host, so a refusal one test
    poses never closes or narrows a host another test sends to.
    """
    monkeypatch.setattr(Pace, "paces", {})


@fixture
def pinnings(monkeypatch: MonkeyPatch) -> Mock:
    """
    Wraps `Pinned.read` in a mock that pins each frame as it does and
    records whether each pin hashed every column apart.
    """
    wrapped = Mock(wraps=Pinned.read)
    monkeypatch.setattr(Pinned, "read", wrapped)

    return wrapped


@fixture
def pools(monkeypatch: MonkeyPatch) -> Mock:
    """
    Wraps `Fetched.pool` in a mock that opens each pool as it does and
    records the requests each was opened for.
    """
    wrapped = Mock(wraps=Fetched.pool)
    monkeypatch.setattr(Fetched, "pool", wrapped)

    return wrapped


@fixture
def prompted(
    authenticate : MagicMock,
    dated        : None,
    reads        : MagicMock,
    typed        : MagicMock
) -> MagicMock:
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


def pytest_terminal_summary(config: Config, terminalreporter: TerminalReporter):
    """
    Writes the seed pytest-randomly shuffled the run with beneath the
    summary, since `--no-header` drops the header line pytest-randomly
    writes it on, and writes nothing where a run turns the plugin off.
    """
    if (seed := config.getoption("randomly_seed", None)) is not None:
        terminalreporter.write_line(f"Using --randomly-seed={seed}")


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
def reads(dated: None) -> Iterator[MagicMock]:
    """
    Replaces the `Auth` that `tidemark.sources.credentials.logins` reads
    a written entry back through, and yields the mock, so a test reads the
    strategy that read-back asked for.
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
    returned or the record it left. Under `pytest-xdist`, workers share that
    clone beneath their common session temp directory through an exclusive
    file lock so the graph runs once per suite without racing.
    """
    gitignore = pytestconfig.rootpath / ".gitignore"
    if (worker := getattr(pytestconfig, "workerinput", {}).get("workerid")) is None:
        return RecordedRun.revisiting(gitignore, tmp_path_factory.mktemp("repository"))

    shared = tmp_path_factory.getbasetemp().parent / "recorded-run"
    shared.mkdir(exist_ok=True)
    cache = shared / "recorded-run.pkl"
    with (shared / "recorded-run.lock").open("w", encoding="utf-8") as lock:
        flock(lock, LOCK_EX)
        if cache.is_file():
            return loads(cache.read_bytes())
        repository = shared / "repository"
        repository.mkdir(exist_ok=True)
        recorded = RecordedRun.revisiting(gitignore, repository)
        staged   = shared / f"recorded-run.{worker}.pkl"
        staged.write_bytes(dumps(recorded))
        staged.replace(cache)
        return recorded


@fixture
def released(
    cataloged   : dict[str, ArchivedSnapshot],
    dated       : None,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    pins        : Path,
    unshared    : None
) -> Iterator[Releasing]:
    """
    Answers the `gh release list`, `gh release view`, and `gh release
    download` a seed runs through `fp`, letting every other command run,
    so no case reaches GitHub, keeps each download under a cache of the
    case's own inside `tmp_path`, as `unshared` keeps it, and reads no
    `packs.json` or `data.toml` at any tag and no entry of the catalog of
    archived snapshots, as for a release published before a release could
    span another's files.

    Yields:
        The stand-in registering the releases a case names, as `Releasing`
        sets out, and reading back the calls it answered.
    """
    fp.allow_unregistered(True)
    monkeypatch.setattr(Packs, "at", classmethod(lambda cls, ref: None))
    resolve = SnapshotManifest.resolved
    monkeypatch.setattr(
        SnapshotManifest,
        "resolved",
        classmethod(
            lambda cls, tag, **options: resolve(
                tag,
                **options
            ) if tag in cataloged else None
        )
    )
    with ExitStack() as stack:
        yield Releasing(fp=fp, stack=stack)


@fixture
def release(released: Releasing) -> Releasing:
    """
    Answers the read of the releases as `gh` answers for a repository that
    has published none, which a case answering otherwise stacks its own
    releases over.

    Returns:
        The stand-in answering it, whose `calls` a case reads.
    """
    released()

    return released


@fixture(scope="session")
def references() -> Bibliography:
    """
    Reads `references.bib` once for every case that only reads the studies
    it holds.
    """
    return Bibliography.shipped()


@fixture
def saved(monkeypatch: MonkeyPatch):
    """
    Stands in a saved AVISO+ login, so a fetch of the Level 3 passes the
    release lacks reaches AVISO's server without one in `~/.netrc`.
    """
    monkeypatch.setattr(
        logins.AvisoLogin,
        "saved",
        classmethod(lambda cls: ("mira", "secret"))
    )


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
def settled_files(monkeypatch: MonkeyPatch):
    """
    Advance the stamp clock past the settling interval for newly written
    files, whose inode change times follow the real clock even when a fetch
    runs at a fixed date.
    """
    def settled() -> int:
        now = escape_hatch.time.time_ns() if escape_hatch.is_travelling() else time_ns()
        return now + 2 * Stamps.settling

    monkeypatch.setattr(store, "time_ns", settled)


@fixture
def shipped(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points every read and write of `stations.parquet` and of the
    `constants.parquet` beside it at a copy inside `tmp_path` and returns
    the copy of the station table, so a test rebuilds both without touching
    the tables the package ships.
    """
    copy = Catalog.destination().copy(tmp_path / "stations.parquet")
    monkeypatch.setattr(Catalog, "destination", classmethod(lambda cls: copy))
    shipping(monkeypatch, Harmonics, tmp_path)

    return copy


@fixture(scope="session")
def shelf() -> dict[tuple[Path, bytes], BaseModel]:
    """
    Holds the record `shelved` read from each file during the run, under the
    path the file resolves to beside the SHA-256 digest of its bytes.
    """
    return {}


@fixture
def shelved(monkeypatch: MonkeyPatch, shelf: dict[tuple[Path, bytes], BaseModel]):
    """
    Reads the station table `Catalog.shipped` reads and each BibTeX file
    `Bibliography.read` reads once for each content it holds during the
    run, so a file a case writes again, as a rebuild through `shipped` does,
    reads again, and hands each case a deep copy of the record it shelved.
    """

    def shelving(
        located : Callable[..., Path],
        read    : Callable[..., BaseModel]
    ) -> classmethod:
        """
        Wraps `read` to return a copy of what it read before from the file
        `located` names, where that file holds the same bytes as it did
        then.
        """

        def kept(cls: type, *given: Path) -> BaseModel:
            """
            Reads the file `located` names once for each content it holds.
            """
            path = located(cls, *given).resolve()
            key  = (path, sha256(path.read_bytes()).digest())

            if key not in shelf:
                shelf[key] = read(cls, *given)

            return shelf[key].model_copy(deep=True)

        return classmethod(kept)

    monkeypatch.setattr(
        Bibliography,
        "read",
        shelving(lambda cls, path: path, Bibliography.read.__func__)
    )
    monkeypatch.setattr(
        Catalog,
        "shipped",
        shelving(lambda cls: cls.destination(), Catalog.shipped.__func__)
    )


@fixture
def shore(data: Store) -> Coastline:
    """
    Writes the cut of a straight shore just west of the Bar Harbor gauge
    into the test's own data root, as `coasted` writes it, which every
    staging of a part measures each sample's distance to the coast from.

    Returns:
        The request the cut was written under.
    """
    return coasted()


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


def rooted(repository: Path, root: Path):
    """
    Lays out under `root` an empty `data` folder beside a link to each
    file of `repository` a tar's credits read, meaning `references.bib`,
    `licenses.toml`, `LICENSE.md`, the fonts, and the license texts.
    """
    (root / "data").mkdir()

    for path in (
        Bibliography.file, Licensing.file,
        Path("LICENSE.md"),
        Path("docs/public/licenses"),
        Path("src/tidemark/site/identity/fonts")
    ):
        (root / path).parent.mkdir(exist_ok=True, parents=True)
        (root / path).symlink_to(repository / path)


def shipping(monkeypatch: MonkeyPatch, record: type[Tables], tmp_path: Path) -> Path:
    """
    Points every read and write of `record`'s Parquet files at copies inside
    `tmp_path` and returns that directory.
    """
    for table in record.model_fields:
        record.destination(table).copy(tmp_path / f"{table}.parquet")

    monkeypatch.setattr(
        record,
        "destination",
        classmethod(lambda cls, table: tmp_path / f"{table}.parquet")
    )

    return tmp_path


@fixture
def compared(monkeypatch: MonkeyPatch, recorded: Path, tmp_path: Path) -> Path:
    """
    Points every read and write of the comparison's Parquet files at copies
    inside `tmp_path` and returns that directory, so a test rebuilds the
    comparison without touching the files the package ships, nor the record
    of what it read, which `recorded` points there too, with the files of
    the network fit, the tide fit, and the air temperature fit beside them.
    """
    shipping(monkeypatch, Accuracy, tmp_path)
    shipping(monkeypatch, Temperature, tmp_path)
    shipping(monkeypatch, Tides, tmp_path)

    return shipping(monkeypatch, Comparison, tmp_path)


@fixture
def measured(monkeypatch: MonkeyPatch, recorded: Path, tmp_path: Path) -> Path:
    """
    Points every read and write of the departures' Parquet files at copies
    inside `tmp_path` and returns that directory, so a test rebuilds the
    departures without touching the files the package ships, nor the record
    of what it read, which `recorded` points there too.
    """
    return shipping(monkeypatch, Findings, tmp_path)


@fixture
def recorded(monkeypatch: MonkeyPatch, release: Releasing, tmp_path: Path) -> Path:
    """
    Points every read and write of `parts.json` at a file inside `tmp_path`,
    which holds no record until a test writes one, and returns its path,
    so a rebuild records the parts it read without touching the record the
    package ships, against a repository that has published no release, as
    `release` answers it, which a case answering otherwise stacks its own
    releases over.
    """
    path = tmp_path / "parts.json"
    monkeypatch.setattr(Origins, "destination", classmethod(lambda cls: path))

    return path


@fixture
def pins(monkeypatch: MonkeyPatch, tmp_path: Path, unshared: None) -> Path:
    """
    Points every read and write of `packs.json` at a file inside `tmp_path`,
    which holds no record until a test writes one, and returns its path,
    and keeps each file a pack links into the cache under `tmp_path` as
    `unshared` keeps it, so a pack pins its files without touching the
    record the package ships or the repository's cache.
    """
    path = tmp_path / "packs.json"
    monkeypatch.setattr(Packs, "destination", classmethod(lambda cls: path))
    monkeypatch.setattr(
        SnapshotManifest,
        "destination",
        classmethod(lambda cls: tmp_path / "data.toml")
    )

    return path


@fixture
def scheduled(monkeypatch: MonkeyPatch, recorded: Path, tmp_path: Path) -> Path:
    """
    Points every read and write of the pass schedule's Parquet files at
    copies inside `tmp_path` and returns that directory, so a test rebuilds
    the schedule without touching the files the package ships, nor the
    record of the parts it read, which `recorded` points there too.
    """
    return shipping(monkeypatch, Schedule, tmp_path)


@fixture
def tuned(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points every read and write of the sweep's shipped Parquet files at
    copies inside `tmp_path` and returns that directory, so a test writes
    them without touching the files the package ships.
    """
    return shipping(monkeypatch, Tuning, tmp_path)


@fixture
def terminal(monkeypatch: MonkeyPatch, request: FixtureRequest):
    """
    Attaches a terminal to the standard input
    `tidemark.sources.credentials.logins` and `tidemark.tooling.cli.fetch`
    read, or a stream no terminal sits behind where a case names `False`
    through an indirect parameter.
    """
    attached = SimpleNamespace(isatty=lambda: getattr(request, "param", True))

    for module in (logins, fetch):
        monkeypatch.setattr(module, "stdin", attached)


@fixture
def threaded(monkeypatch: MonkeyPatch) -> MagicMock:
    """
    Settles every part a fetch keeps on threads in place of the pool of
    processes the command opens, which serve the same calls without starting
    a process.

    Returns:
        The stand-in for `pool`, which records each pool the command opens.
    """
    opened = MagicMock(wraps=ThreadPoolExecutor)
    monkeypatch.setattr(fetch, "pool", opened)

    return opened


@fixture
def transport(
    monkeypatch : MonkeyPatch,
    request     : FixtureRequest
) -> list[PreparedRequest]:
    """
    Answers each request any session sends through `HTTPAdapter.send` with
    the next answer a case names through an indirect parameter, each a
    status beside the headers it carries, or with a bare 200 once none is
    left, so a test reads the headers and the address each request carried
    as the transport received it, without opening a socket.

    Returns:
        Each request in the order the transport received it.
    """
    sent: list[PreparedRequest] = []
    answers = iter(getattr(request, "param", ()))

    def send(adapter: HTTPAdapter, prepared: PreparedRequest, **_: object) -> Response:
        """
        Records `prepared` and answers it in place of `adapter`.
        """
        sent.append(prepared)

        return responded(prepared, *next(answers, (200,)))

    monkeypatch.setattr(HTTPAdapter, "send", send)

    return sent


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


@fixture
def waited(monkeypatch: MonkeyPatch, request: FixtureRequest) -> list[float]:
    """
    Records each wait a refused request would sleep through before it is
    sent again in place of sleeping, on a clock every pace reads that moves
    on by each wait recorded, starting at zero or the instant the case
    supplies through an indirect parameter.

    Returns:
        The waits in the order they were drawn, in seconds.
    """
    waits: list[float] = []
    started            = getattr(request, "param", 0.0)
    monkeypatch.setattr(Fetched.patience, "sleep", waits.append)
    monkeypatch.setattr(OciPuller.patience, "sleep", waits.append)
    # Add each wait to the previous instant, as Pace does. Summing the waits
    # first can round down and leave the frozen clock short of the deadline.
    monkeypatch.setattr(pacing, "monotonic", lambda: reduce(add, waits, started))

    return waits


def withhold(patch: MonkeyPatch, root: Path):
    """
    Clears every shell variable `Withheld` lists, where the docstring
    of each group says what its variables hold, then points `HOME` and
    `TIDEMARK_SCRATCH_DIR` at empty directories made under `root`, so a tool
    that falls back to `~` finds none of the developer's files there and
    scratch clones never touch the machine's temporary directory.
    """
    for name in Withheld().names:
        patch.delenv(name, raising=False)

    # `mkdtemp` makes each directory without reading the entries beside it.
    patch.setenv("TIDEMARK_SCRATCH_DIR", mkdtemp(dir=root, prefix="scratch"))
    patch.setenv("HOME", mkdtemp(dir=root, prefix="home"))


@fixture
def cataloged(monkeypatch: MonkeyPatch) -> dict[str, ArchivedSnapshot]:
    """
    Answers the catalog of archived snapshots from a mapping the case fills,
    empty until it does, so a replay or a pack of a historical tag resolves
    no snapshot the package ships.

    Returns:
        The mapping, each entry under its tag.
    """
    entries: dict[str, ArchivedSnapshot] = {}
    read = DataPins.shipped
    monkeypatch.setattr(DataPins, "at", classmethod(lambda cls, ref: None))
    monkeypatch.setattr(
        DataPins,
        "shipped",
        classmethod(
            lambda cls: (
                DataPins(
                    archive    = entries,
                    digest     = "sha256:" + "0"*64,
                    parts      = "sha256:" + "0"*64,
                    repository = "ghcr.io/nucapstone/tidemark-data"
                )
                if entries else read()
            )
        )
    )

    return entries


@fixture
def unshared(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Keeps the files a release spans under a cache of the case's own inside
    `tmp_path`, reading no worktree's cache, so no case reads or writes the
    cache every worktree of the repository shares.
    """
    monkeypatch.delenv("ORAS_CACHE", raising=False)
    monkeypatch.setattr(Release, "cache", staticmethod(lambda: tmp_path / "downloads"))
    monkeypatch.setattr(
        Worktrees,
        "read",
        classmethod(lambda cls, checkout: Worktrees(paths=(), root=tmp_path))
    )
