"""
Pins the repository audit, running each check over a scratch copy of the
files it reads with one of them drifted, and over the tree as it stands.
"""

from collections.abc import Callable
from pathlib         import Path
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param
from re              import sub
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
    Copies every file the audit reads into a scratch directory and enters
    it.
    """
    root = pytestconfig.rootpath
    copytree(root / ".github", tmp_path / ".github")
    for name in ("CITATION.cff", "CONTRIBUTING.md", "README.md", "pyproject.toml"):
        copy(root / name, tmp_path / name)
    monkeypatch.chdir(tmp_path)
    return tmp_path


@mark.parametrize(
    "check, path, pattern, replacement, message",
    [
        param(
            "labels",
            ".github/labels.toml",
            r'description = "[^"]*"',
            'description = "drifted"',
            "CONTRIBUTING.md label rows that differ",
            id = "labels-description"
        ),
        param(
            "labels",
            ".github/release.yml",
            r"        - (\S+ \w+)\n",
            "        - 🦈 shark\n",
            "release.yml names labels the registry lacks",
            id = "labels-undeclared"
        ),
        param(
            "labels",
            ".github/release.yml",
            r"        - (\S+ \w+)\n",
            r"        - \1\n        - \1\n",
            "labels in more than one release.yml category",
            id = "labels-twice"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "([0-9a-f]{6})"',
            r'color       = "\1ff"',
            "not six lowercase hex digits",
            id = "labels-hex-shape"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'(color       = "([0-9a-f]{6})"\n(?:.*\n)*?color       = )"[0-9a-f]{6}"',
            r'\1"\2"',
            "label colors shared by more than one label",
            id = "labels-hex-shared"
        ),
        param(
            "parity",
            "CITATION.cff",
            r"version         : \S+",
            "version         : 9.9.9",
            "CITATION.cff version",
            id = "parity-citation-version"
        ),
        param(
            "parity",
            "README.md",
            r"3\.14\+",
            "3.15+",
            "README.md Python badge",
            id = "parity-badge"
        ),
        param(
            "parity",
            "pyproject.toml",
            r'hatchling==[^"]*"',
            'hatchling"',
            "not an exact pin",
            id = "parity-hatchling"
        ),
        param(
            "parity",
            ".github/workflows/draft.yml",
            r"actions/checkout@\w+",
            "actions/checkout@0000000",
            "actions/checkout in",
            id = "parity-action-pin"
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
            r"runs:\n",
            "runs: &runs\n",
            "rejects a YAML anchor",
            id = "manifests-anchor"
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
    target = tree / path
    text   = target.read_text(encoding="utf-8")
    edited = sub(pattern, replacement, text, count=1)
    assert edited != text
    target.write_text(edited, encoding="utf-8")

    assert getattr(audit, check)() == 1
    assert message in capsys.readouterr().out


@mark.parametrize("check", ["gate", "labels", "manifests", "parity"])
def test_tree_as_it_stands_passes_its_check(audit: ModuleType, check: str, tree: Path):
    """
    Asserts that the copied tree passes the `check` unchanged.
    """
    assert getattr(audit, check)() == 0
