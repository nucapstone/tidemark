"""
Sets the example count on Hypothesis's built-in profiles, two hundred under
the `ci` profile Hypothesis loads on a CI runner and twenty-five under
`default`. Holds every fixture the suite shares, covering the `data` root
a test fills, the loader that imports a task script as a module, and the
snapshot the `fixtures/` directory pins as a plain file.

Isolates each test from the machine running it by clearing the shell
variables that would otherwise change a result, meaning the ones a console
reads before it decides whether to print color, the ones holding a NASA
Earthdata login, and the ones naming where a tool looks for its own
configuration files.

`HOME` points at an empty directory the test owns, so nothing reads the
developer's `~/.netrc`, and a test can open a network connection only when
it carries the `network` mark.
"""

from collections.abc  import Callable
from hypothesis       import settings
from importlib.util   import module_from_spec, spec_from_file_location
from pathlib          import Path
from pytest           import Config, Item, MonkeyPatch, TempPathFactory, fixture, mark
from syrupy.assertion import SnapshotAssertion
from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode
from types import ModuleType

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
def data(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points `tidemark.cache.data` at `tmp_path` and returns it, so a test
    fills a data root of its own.
    """
    monkeypatch.setattr("tidemark.cache.data", tmp_path)
    return tmp_path


@fixture(autouse=True)
def environment(monkeypatch: MonkeyPatch, tmp_path_factory: TempPathFactory):
    """
    Clears every shell variable that lets the machine running the suite
    change a result. A console reads some of them before it decides whether
    to print color and how wide the terminal is, some hold a NASA Earthdata
    login, and the rest name the directories where a tool looks for its own
    configuration files, which the XDG convention defines.

    Sets `TERM` to `dumb`, which stops a console choosing a color system at
    all, then points `HOME` at an empty directory the test owns, so a tool
    that falls back to `~` finds none of the developer's files there.
    """
    for name in (
        "CLICOLOR", "COLORTERM", "COLUMNS", "EARTHDATA_PASSWORD",
        "EARTHDATA_TOKEN", "EARTHDATA_USERNAME", "FORCE_COLOR", "LINES",
        "NETRC", "NO_COLOR", "TTY_COMPATIBLE", "TTY_INTERACTIVE",
        "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"
    ):
        monkeypatch.delenv(name, raising=False)

    monkeypatch.setenv("HOME", str(tmp_path_factory.mktemp("home")))
    monkeypatch.setenv("TERM", "dumb")


@fixture
def load_task(pytestconfig: Config) -> Callable[[str], ModuleType]:
    """
    Returns a loader that imports the task script at a path under the
    worktree root as a module, so a test calls its checks directly.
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
    test from opening a connection, and a test carrying this second mark can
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
