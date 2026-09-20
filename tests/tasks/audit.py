"""
Pins that each repository audit check can still fail, running it over a
scratch copy of the files it reads with one of them drifted.
"""

from collections.abc import Callable
from pathlib         import Path
from pytest          import Config, MonkeyPatch, fixture, mark, param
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
    for name in (".github", ".mise/tasks"):
        copytree(root / name, tmp_path / name)
    for name in ("CITATION.cff", "LICENSE.md", "pyproject.toml"):
        copy(root / name, tmp_path)
    copy(root / ".mise" / "config.toml", tmp_path / ".mise")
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
            "labels",
            ".github/release.yml",
            r"        - 🌗 analysis\n",
            "",
            "registry labels in no release.yml category: 🌗 analysis",
            id = "labels-uncategorized"
        ),
        param(
            "labels",
            ".github/release.yml",
            r"        - ⛵ tooling\n",
            "        - ⛵ tooling\n        - 🌗 analysis\n",
            "labels in more than one release.yml category: 🌗 analysis",
            id = "labels-two-categories"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e8c840"',
            'color       = "orange"',
            "labels.0.color: String should match pattern",
            id = "labels-color-malformed"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e8c840"',
            'color       = "E8C840"',
            "labels.0.color: String should match pattern",
            id = "labels-color-uppercase"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r"\[\[labels\]\]\n",
            '[[labels]]\nemoji       = "wrong"\n',
            "labels.0.emoji: Extra inputs are not permitted",
            id = "labels-row-extra"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'description = "Matchup[^\n]*\n',
            "",
            "labels.0.description: Field required",
            id = "labels-row-incomplete"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r"\[\[labels\]\]\n",
            'stray       = "x"\n[[labels]]\n',
            "stray: Extra inputs are not permitted",
            id = "labels-file-extra"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'name        = "🦞 bug"',
            'name        = "🌗 analysis"',
            "labels the registry declares more than once",
            id = "labels-name-shared"
        ),
        param(
            "labels",
            ".github/labels.toml",
            r'color       = "e8876f"',
            'color       = "e8c840"',
            "label colors shared by more than one label",
            id = "labels-color-shared"
        ),
        param(
            "labels",
            ".github/CONTRIBUTING.md",
            r"Matchup, the error budget, and the figures that show them \|",
            "Matchup and the error budget |",
            "label rows that differ from .github/labels.toml: 🌗 analysis",
            id = "labels-guide-drift"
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
            "parity",
            ".mise/tasks/gha/summarize.py",
            r'jinja2==\S+?"',
            'jinja2==3.0.0"',
            "jinja2 pin",
            id = "parity-jinja-pin"
        ),
        param(
            "gate",
            ".github/workflows/ci.yml",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "gate job names that main.json does not require as checks",
            id = "gate-renamed"
        ),
        param(
            "gate",
            ".github/rulesets/main.json",
            r"⚓ All Clear",
            "⚓ Nearly Clear",
            "requires checks that match no gate job's name",
            id = "gate-context-drift"
        ),
        param(
            "gate",
            ".github/workflows/pages.yml",
            r"\n  gate:\n",
            "\n  landing:\n",
            "ends on no gate job",
            id = "gate-missing"
        ),
        param(
            "gate",
            ".github/workflows/pages.yml",
            r"needs           : \[build, deploy\]",
            "needs           : build",
            "the gate job does not wait for deploy",
            id = "gate-unwatched"
        ),
        param(
            "gate",
            ".github/workflows/pages.yml",
            r"    needs           : \[build, deploy\]\n",
            "",
            "the gate job does not wait for build and deploy",
            id = "gate-needs-absent"
        ),
        param(
            "gate",
            ".github/workflows/ci.yml",
            r"\n  gate:\n    name +: [^\n]*\n",
            "\n  gate:\n",
            "the gate job sets no name",
            id = "gate-unnamed"
        ),
        param(
            "summaries",
            ".github/workflows/pages.yml",
            r"run  : mise run py:coverage\n",
            "run  : mise run py:coverage -- --cov-report "
            '"markdown-append:$GITHUB_STEP_SUMMARY"\n',
            "writes to the step summary",
            id = "summaries-written"
        ),
        param(
            "summaries",
            ".github/actions/provision/action.yml",
            r"    - name : Install mise tools",
            "    - name  : Note the run\n"
            "      shell : bash\n"
            '      run   : echo done >> "$GITHUB_STEP_SUMMARY"\n'
            "\n"
            "    - name : Install mise tools",
            "the action writes to the step summary",
            id = "summaries-action"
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
            "runs uv without --exact --locked or --exact --script",
            id = "syncs-inexact"
        ),
        param(
            "syncs",
            ".mise/tasks/gha/summarize.py",
            r"uv run --exact --script",
            "uv run --script",
            "runs uv without --exact --locked or --exact --script",
            id = "syncs-script-inexact"
        ),
        param(
            "syncs",
            ".mise/config.toml",
            r"uv run --exact --locked python -m drafts\.lint",
            "uv run python -m drafts.lint",
            "the drafts:lint task runs uv without --exact --locked",
            id = "syncs-inline-task-inexact"
        ),
        param(
            "syncs",
            ".mise/config.toml",
            r"mkdir -p \"\$entry\"",
            "uv run pip install anything",
            "the workspace:link task runs uv without --exact --locked",
            id = "syncs-inline-task-body-inexact"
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
    check       : str,
    message     : str,
    path        : str,
    pattern     : str,
    replacement : str,
    tree        : Path
):
    """
    Asserts that drifting one file the `check` reads makes it yield an
    annotation naming the drift.
    """
    target    = tree / path
    edited, n = subn(pattern, replacement, target.read_text(encoding="utf-8"), count=1)
    assert n == 1
    target.write_text(edited, encoding="utf-8")

    assert message in "\n".join(getattr(audit, check)())


def test_gate_audits_a_yaml_workflow(audit: ModuleType, tree: Path):
    """
    Asserts that the audit reads a workflow whose file ends in `.yaml`,
    since GitHub runs a workflow file with either extension.
    """
    source = tree / ".github/workflows/pages.yml"
    source.with_suffix(".yaml").write_text(
        source.read_text(encoding="utf-8").replace("\n  gate:\n", "\n  landing:\n"),
        encoding = "utf-8"
    )
    source.unlink()

    assert "ends on no gate job" in "\n".join(audit.gate())


def test_labels_reports_every_malformed_row(audit: ModuleType, tree: Path):
    """
    Asserts that one run of the label check names every row that fails the
    parse, so a second malformed color is not hidden behind the first.
    """
    catalog = tree / ".github/labels.toml"
    catalog.write_text(
        (
            catalog.read_text(encoding="utf-8")
                   .replace('"e8c840"', '"orange"')
                   .replace('"e8876f"', '"E8876F"')
        ),
        encoding = "utf-8"
    )
    found = "\n".join(audit.labels())

    assert "labels.0.color" in found
    assert "labels.1.color" in found


def test_syncs_passes_an_inline_task_that_invokes_no_uv(
    audit : ModuleType,
    tree  : Path
):
    """
    Asserts that an inline task whose body reaches uv nowhere clears the
    check, since the rule holds every `uv run` to the arguments it opens on
    rather than holding every task to being one.
    """
    assert [line for line in audit.syncs() if "workspace:link" in line] == []
