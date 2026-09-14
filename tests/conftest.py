"""
Registers the Hypothesis profiles the suite runs under, the `run_cli`
fixture returning the command runner, the `load_task` loader that imports a
task script as a module, and the `snapshot` extension that pins an expected
output as a plain file under `fixtures/`. The `ci` profile runs two hundred
examples with no deadline on the runner and `dev` runs twenty-five locally.
"""

from collections.abc  import Callable
from common.cli       import CliRun, invoke
from hypothesis       import HealthCheck, settings
from importlib.util   import module_from_spec, spec_from_file_location
from os               import environ
from pathlib          import Path
from pytest           import Config, fixture
from syrupy.assertion import SnapshotAssertion
from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode
from syrupy.location               import PyTestLocation
from types import ModuleType

settings.register_profile(
    "ci",
    deadline              = None,
    max_examples          = 200,
    suppress_health_check = [HealthCheck.too_slow]
)
settings.register_profile("dev", max_examples=25)
settings.load_profile("ci" if environ.get("GITHUB_ACTIONS") else "dev")


class PlainFile(SingleFileSnapshotExtension):
    """
    Writes each snapshot as a plain text file at
    `fixtures/<module>/<test>.txt` beside the tests that read it, named
    after the test.
    """

    _write_mode    = WriteMode.TEXT
    file_extension = "txt"

    @classmethod
    def dirname(cls, *, test_location: PyTestLocation) -> str:
        """
        Returns the `fixtures/<module>` directory beside the test module.
        """
        return str(
            Path(test_location.filepath).parent / "fixtures" / test_location.basename
        )


@fixture
def load_task(pytestconfig: Config) -> Callable[[str], ModuleType]:
    """
    Returns a loader that imports the task script at a path under the
    worktree root as a module, so a test calls its checks directly.
    """
    def load(path: str) -> ModuleType:
        spec   = spec_from_file_location(Path(path).stem, pytestconfig.rootpath / path)
        module = module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    return load


@fixture(scope="session")
def run_cli() -> Callable[..., CliRun]:
    """
    Returns the command runner, session-scoped so a Hypothesis test can take
    it inside `@given`.
    """
    return invoke


@fixture
def snapshot(snapshot: SnapshotAssertion) -> SnapshotAssertion:
    """
    Routes every snapshot through the plain-file extension.
    """
    return snapshot.use_extension(PlainFile)
