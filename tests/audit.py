"""
Pins that each repository audit check can still fail, running it over a
scratch copy of the files it reads with one of them drifted.
"""

from collections.abc import Callable
from pathlib         import Path
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param
from re              import subn
from shutil          import copy, copytree
from types           import ModuleType


@fixture
def audit(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the audit task script.
    """
    return load_task(".mise/tasks/repo/audit.py")


@fixture
def tree(monkeypatch: MonkeyPatch, pytestconfig: Config, tmp_path: Path) -> Path:
    """
    Copies every file the audit reads into a scratch directory, marks the
    directory trusted for mise, and enters it.
    """
    root = pytestconfig.rootpath
    copytree(root / ".github", tmp_path / ".github")
    copytree(root / ".mise" / "tasks", tmp_path / ".mise" / "tasks")
    for name in (
        "CITATION.cff", "CONTRIBUTING.md", "LICENSE.md", "README.md", "pyproject.toml"
    ):
        copy(root / name, tmp_path)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(tmp_path))
    return tmp_path


@mark.parametrize(
    "check, path, pattern, replacement, message",
    [
        param(
            "labels",
            ".github/release.yml",
            r"        - \S+ \w+\n",
            "        - 🦈 shark\n",
            "release.yml names labels the registry lacks",
            id = "labels-undeclared"
        ),
        param(
            "parity",
            "CITATION.cff",
            r"license         : \S+",
            "license         : Apache-2.0",
            "CITATION.cff license",
            id = "parity-citation-license"
        ),
        param(
            "gate",
            ".github/workflows/ci.yml",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "requires checks no gate job carries",
            id = "gate-renamed"
        ),
        param(
            "manifests",
            ".github/actions/provision/action.yml",
            r"    - name : Install",
            "    - &install\n      name : Install",
            "rejects a YAML anchor",
            id = "manifests-anchor"
        ),
        param(
            "syncs",
            ".mise/tasks/py/test",
            r"uv run --exact --locked",
            "uv run --locked",
            "runs uv without --exact --locked as its first arguments",
            id = "syncs-inexact"
        ),
        param(
            "tasks",
            ".mise/tasks/py/check",
            r'alias       = "check"',
            'alias       = "test"',
            "is used by multiple tasks",
            id = "tasks-alias-shared"
        )
    ]
)
def test_drift_fails_its_check(
    audit       : ModuleType,
    capsys      : CaptureFixture[str],
    check       : str,
    message     : str,
    path        : str,
    pattern     : str,
    replacement : str,
    tree        : Path
):
    """
    Asserts that drifting one file the `check` reads makes it return one and
    annotate the drift.
    """
    target    = tree / path
    edited, n = subn(pattern, replacement, target.read_text(encoding="utf-8"), count=1)
    assert n == 1
    target.write_text(edited, encoding="utf-8")

    assert getattr(audit, check)() == 1
    assert message in capsys.readouterr().out
