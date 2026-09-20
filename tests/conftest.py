"""
Sets the example count on Hypothesis's built-in profiles, two hundred under
the `ci` profile Hypothesis loads on a CI runner and twenty-five under
`default`. Defines the fixtures the suite shares, where `answering` points
a record's session at a stand-in returning canned responses without a
network call, `checkout` returns the root the hooks resolve a written file
against, `data` points a `Store` at a directory the test owns, `load_task`
imports a task script as a module, `scratch` returns a directory outside
every checkout, `shipped` points `stations.csv` at a copy the test owns,
`snapshot` pins an expected output as a plain file under `fixtures/`,
`trusted` enters a temporary directory and marks it trusted for mise, and
`workspace` points the hooks' parent-level rules at a directory the test
owns.

Isolates each test from the machine running it by clearing the shell
variables that would otherwise change a result, meaning the ones a console
reads before it decides whether to print color, the ones holding a NASA
Earthdata login, the files a GitHub Actions runner collects a step's outputs
and a run's summary page from, and the ones naming where a tool keeps its
configuration, data, and state.

`HOME` points at an empty directory the test owns, so nothing reads the
developer's `~/.netrc`, and `HOOKS_STATE_DIR` points at another so no test
reads or writes the advisory ledger a real session keeps. A test can open
a network connection only when it carries the `network` mark, which the
collection hook turns into pytest-socket's `enable_socket` mark.
"""

from collections.abc  import Callable
from common.hooks     import SCRATCH
from common.services  import Answered, Recorded
from hypothesis       import settings
from importlib.util   import module_from_spec, spec_from_file_location
from pathlib          import Path
from pytest           import Config, Item, MonkeyPatch, TempPathFactory, fixture, mark
from syrupy.assertion import SnapshotAssertion
from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode
from types import ModuleType

from hooks.paths             import Checkout
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.schemas import Fetched
from tidemark.storage.cache  import Store

settings.register_profile("ci", settings.get_profile("ci"), max_examples=200)
settings.register_profile("default", settings.get_profile("default"), max_examples=25)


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
def answering(monkeypatch: MonkeyPatch) -> Callable[..., Recorded]:
    """
    Answers a record's requests without any of them reaching a service,
    undone when the test ends so no patch reaches the next one.

    Returns:
        A function pointing a record's session at a stand-in that returns
        each response given and records every call.
    """
    def point(record: type[Fetched], *answers: Answered) -> Recorded:
        """
        Points `record`'s session at a stand-in answering with `answers`.
        """
        session = Recorded.answering(*answers)
        monkeypatch.setattr(record, "connection", classmethod(lambda cls: session))

        return session

    return point


@fixture
def shipped(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points every read and write of `stations.csv` at a copy inside
    `tmp_path`, so a test rebuilds the table without touching the one the
    package ships.

    Returns:
        That copy.
    """
    copy = tmp_path / "stations.csv"
    copy.write_bytes(Catalog.destination().read_bytes())
    monkeypatch.setattr(Catalog, "destination", classmethod(lambda cls: copy))

    return copy


@fixture
def checkout() -> Checkout:
    """
    Returns the checkout the hooks resolve a written file against, so a
    hook case joins a relative path against one root rather than each module
    deriving its own.
    """
    return Checkout()


@fixture
def scratch() -> Path:
    """
    Returns a directory outside every checkout, so a case can pose a file
    that no repository rule and no parent-level rule matches.
    """
    return SCRATCH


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
    Clears a set of shell variables that would let the machine running the
    suite change a result. A console reads some of them before it decides
    whether to print color and how wide the terminal is, some hold a NASA
    Earthdata login, `GITHUB_OUTPUT` and `GITHUB_STEP_SUMMARY` name the
    files a GitHub Actions runner collects a step's outputs and a run's
    summary page from, and the rest name the directories where a tool keeps
    its configuration, data, and state, which the XDG convention defines.

    Sets `TERM` to `dumb`, which stops a console writing to a real terminal
    from choosing a color system, then points `HOME` at an empty directory
    the test owns, so a tool that falls back to `~` finds none of the
    developer's files there.
    """
    for name in (
        "CLICOLOR", "COLORTERM", "COLUMNS", "EARTHDATA_PASSWORD", "EARTHDATA_TOKEN",
        "EARTHDATA_USERNAME", "FORCE_COLOR", "GITHUB_OUTPUT", "GITHUB_STEP_SUMMARY",
        "LINES", "NETRC", "NO_COLOR", "TTY_COMPATIBLE",
        "TTY_INTERACTIVE", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"
    ):
        monkeypatch.delenv(name, raising=False)

    # `mktemp` puts the directory beside `tmp_path`, which stays empty for the test.
    monkeypatch.setenv("HOOKS_STATE_DIR", str(tmp_path_factory.mktemp("ledger")))
    monkeypatch.setenv("HOME", str(tmp_path_factory.mktemp("home")))
    monkeypatch.setenv("TERM", "dumb")


@fixture
def load_task(pytestconfig: Config) -> Callable[[str], ModuleType]:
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
def snapshot(snapshot: SnapshotAssertion) -> SnapshotAssertion:
    """
    Routes every snapshot through the plain-file extension.
    """
    return snapshot.use_extension(PlainFile)


@fixture
def trusted(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Enters `tmp_path`, marks it trusted for mise, and roots `Store` there.

    The autouse `environment` fixture points `HOME` at an empty directory,
    so mise stops counting the developer's own `~/.config/mise/config.toml`
    as its global config, meets it again on the path it walks up from a
    worktree, and stops there rather than rendering anything. Entering
    `tmp_path` starts that walk outside the developer's home directory, so
    it never meets that file.

    Returns:
        That directory.
    """
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(tmp_path))
    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: tmp_path))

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
