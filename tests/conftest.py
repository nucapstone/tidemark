"""
Sets the example count on Hypothesis's built-in profiles, two hundred under
the `ci` profile Hypothesis loads on a CI runner and twenty-five under
`default`, which also drops the deadline the `ci` profile already drops, so
a heavily loaded machine fails no test a runner passes. It also defines the
fixtures the suite shares, each described where it is defined.

The autouse `environment` fixture isolates every test from the machine
running it, and the collection hook lets a test open a network connection
only when it carries the `network` mark.
"""

from collections.abc   import Iterator
from common.audit      import Copy
from common.granules   import Archive, Service
from common.hooks      import SCRATCH
from common.services   import Answered, Answering, Recorded
from common.tasks      import ManifestWriter, TaskLoader
from functools         import partial
from hypothesis        import settings
from importlib.util    import module_from_spec, spec_from_file_location
from matplotlib        import rc_context
from matplotlib.axes   import Axes
from matplotlib.figure import Figure
from pathlib           import Path
from pydantic          import BaseModel
from pytest            import Config, Item, MonkeyPatch, TempPathFactory, fixture, mark
from subprocess        import run
from syrupy.assertion  import SnapshotAssertion
from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode
from types import ModuleType, SimpleNamespace

from hooks.paths             import Checkout
from tidemark.figures.theme  import Theme
from tidemark.gauges.catalog import Catalog
from tidemark.storage.store  import Store
from tidemark.swot.schedule  import Schedule
from tidemark.swot.schemas   import OpendapPass

settings.register_profile("ci", settings.get_profile("ci"), max_examples=200)
settings.register_profile(
    "default",
    settings.get_profile("default"),
    deadline     = None,
    max_examples = 25
)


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
    The shell variables the autouse `environment` fixture clears before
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

    login: tuple[str, ...] = (
        "EARTHDATA_PASSWORD", "EARTHDATA_TOKEN", "EARTHDATA_USERNAME", "NETRC"
    )
    """
    The variables holding a NASA Earthdata login, and `NETRC`, which names
    the file `earthaccess` reads a saved login from.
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
    monkeypatch.setattr("tidemark.swot.schemas.download", stand_in)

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


@fixture
def axes() -> Iterator[Axes]:
    """
    Yields the empty axes of a chart with the shipped theme in force until
    the test ends, on a figure built directly rather than through pyplot, so
    no test reaches a plotting backend.
    """
    with rc_context(Theme().params):
        yield Figure().subplots()


@fixture
def checkout() -> Checkout:
    """
    Builds the checkout the hooks resolve a written file against, the one
    root every hook case joins a relative path to.
    """
    return Checkout()


@fixture
def clone(data: Store, pytestconfig: Config) -> Store:
    """
    Makes the directory above `data` a git clone holding one commit of a
    `uv.lock` beside the repository's own `.gitignore`, so a recorded run
    reads its revision from a clone of its own, whose `.gitignore` covers
    what the run writes exactly as the repository's does.

    Returns:
        `data`, whose repository is now that clone.
    """
    root = data.root.parent
    git  = partial(run, capture_output=True, check=True, cwd=root)

    (root / "uv.lock").write_text("version = 1\n", encoding="utf-8")
    (pytestconfig.rootpath / ".gitignore").copy(root / ".gitignore")

    git(["git", "init"])
    git(["git", "add", ".gitignore", "uv.lock"])
    git(
        [
            "git", "-c", "commit.gpgsign=false", "-c", "user.email=tests@tidemark.fyi",
            "-c", "user.name=Tidemark", "commit", "--message", "Clone a revision"
        ]
    )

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
def environment(monkeypatch: MonkeyPatch, tmp_path_factory: TempPathFactory):
    """
    Clears every shell variable `Withheld` lists, where the docstring of
    each group says what its variables hold.

    Sets `TERM` to `dumb`, which stops a console writing to a real terminal
    from choosing a color system, then points `HOME`, `HOOKS_STATE_DIR`,
    and `HOOKS_SCRATCH_DIR` at empty directories the test owns, so a tool
    that falls back to `~` finds none of the developer's files there, no
    test reads or writes the advisory ledger a real session keeps, and no
    test sweeps the machine's own `/tmp`. The free space the disk advisory
    reads is set well above its floor, so a runner's small disk leaves every
    session verdict unchanged, and a case posing a full disk sets its own.

    mise reads a configuration file out of every directory above the one it
    runs in, as well as the file at `HOME`. Moving `HOME` therefore leaves
    the developer's own configuration sitting above the checkout as an
    ordinary ancestor rather than as the global file, and mise stops on it
    as one it has never been told to trust. The two `MISE_` variables name
    that file as one to skip and this checkout as one to trust, so a test
    can read the task listing.
    """
    for name in Withheld().names:
        monkeypatch.delenv(name, raising=False)

    settled = Path.home() / ".config" / "mise" / "config.toml"

    # `mktemp` puts the directory beside `tmp_path`, which stays empty for the test.
    monkeypatch.setenv("HOOKS_SCRATCH_DIR", str(tmp_path_factory.mktemp("scratch")))
    monkeypatch.setenv("HOOKS_STATE_DIR", str(tmp_path_factory.mktemp("ledger")))
    monkeypatch.setenv("HOME", str(tmp_path_factory.mktemp("home")))
    monkeypatch.setattr(
        "hooks.sweep.disk_usage",
        lambda path: SimpleNamespace(free=2**50)
    )
    monkeypatch.setenv("MISE_IGNORED_CONFIG_PATHS", str(settled))
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(Path(__file__).parent.parent))
    monkeypatch.setenv("TERM", "dumb")


@fixture
def linked(workspace: Path) -> Path:
    """
    Lays out a workspace carrying the `.claude` directory a session started
    there reads its agents, settings, hooks, and skills from. A case starts
    in this state unless it poses a workspace with no linked agents or
    skills, or a checkout with no workspace above it.
    """
    for piece in ("agents", "skills"):
        (workspace / ".claude" / piece).mkdir(parents=True)

    return workspace


@fixture(scope="session")
def load_task(pytestconfig: Config) -> TaskLoader:
    """
    Imports a task script as a module, so a test calls that script's checks
    directly.

    Returns:
        A loader taking a path under the worktree root.
    """
    def load(path: str) -> ModuleType:
        """
        Imports the script at `path` under the worktree root as a module
        named for its file stem.
        """
        spec   = spec_from_file_location(Path(path).stem, pytestconfig.rootpath / path)
        module = module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    return load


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


@fixture
def scratch() -> Path:
    """
    Supplies a directory outside every checkout, so a case can pose a file
    that no repository rule and no parent-level rule matches.
    """
    return SCRATCH


@fixture
def service(monkeypatch: MonkeyPatch, tmp_path: Path) -> Service:
    """
    Points every request to PO.DAAC's OPeNDAP service at a stand-in reading
    each pass out of the whole pass `whole` writes, which a case sets to
    refuse a pass, fail it, cut its answer short or a line short, or move it
    far from every gauge by naming its stem.
    """
    stand_in = Service(tmp_path)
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
def snapshot(snapshot: SnapshotAssertion) -> SnapshotAssertion:
    """
    Routes every snapshot through the plain-file extension.
    """
    return snapshot.use_extension(PlainFile)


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
def workspace(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points the hooks' `Checkout` at a worktree inside `tmp_path` and returns
    the workspace above it, so a case for the untracked trees beside a bare
    clone's worktrees reads the same in a worktree and in a plain clone.
    """
    monkeypatch.setattr(
        Checkout,
        "repository",
        classmethod(lambda cls: tmp_path / "worktrees" / "24-slug")
    )

    return tmp_path
