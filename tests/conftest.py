"""
Sets the example count on Hypothesis's built-in profiles, two hundred under
the `ci` profile Hypothesis loads on a CI runner and twenty-five under
`default`. Defines the `load_task` fixture, which imports a task script as a
module, and the `snapshot` fixture, which pins an expected output as a plain
file under `fixtures/`.
"""

from collections.abc  import Callable
from hypothesis       import settings
from importlib.util   import module_from_spec, spec_from_file_location
from pathlib          import Path
from pytest           import Config, MonkeyPatch, fixture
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


@fixture
def root(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points `tidemark.cache.data` at `data/` under `tmp_path` and returns
    `tmp_path`, so the fetched files and the pipeline's cache beside them
    both sit under one root this test alone writes to.
    """
    monkeypatch.setattr("tidemark.cache.data", tmp_path / "data")
    return tmp_path


@fixture
def snapshot(snapshot: SnapshotAssertion) -> SnapshotAssertion:
    """
    Routes every snapshot through the plain-file extension.
    """
    return snapshot.use_extension(PlainFile)
