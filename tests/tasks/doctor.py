"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, MISE, ROOT
from pathlib      import Path
from pytest       import mark

CHECKS = MISE["doctor"]["checks"]


@mark.parametrize(
    "check",
    [name for name, declared in CHECKS.items() if "uv run" in declared["run"]]
)
def test_a_check_running_uv_fails_a_clone_without_a_venv(check: str, tmp_path: Path):
    """
    Pins that the check fails a clone carrying the manifest but no `.venv`,
    and leaves no `.venv` behind, since `uv run` creates a missing project
    environment even under `--no-sync` and a doctor check only inspects
    the machine.
    """
    (ROOT / "pyproject.toml").copy_into(tmp_path)

    finished = Command.check(check).ran(tmp_path)

    assert (finished.returncode, (tmp_path / ".venv").exists()) == (1, False)
