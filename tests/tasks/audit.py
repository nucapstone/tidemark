"""
Pins that each repository audit check can still fail, running it over a
scratch copy of the files it reads with one of them drifted.
"""

from collections.abc import Callable
from common.files    import rewritten
from pathlib         import Path
from pytest          import Config, fixture, mark, param
from re              import subn
from shutil          import copy, copytree
from types           import ModuleType

from tidemark.docs.pages import Page, Tasks


@fixture
def audit(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the audit task script.
    """
    return load_task(".mise/tasks/repo/audit.py")


@fixture
def tree(pytestconfig: Config, trusted: Path) -> Path:
    """
    Copies every file the audit reads into the temporary directory the
    `trusted` fixture entered.

    Returns:
        That directory.
    """
    root = pytestconfig.rootpath
    for name in (".github", ".mise/tasks"):
        copytree(root / name, trusted / name)
    for name in ("CITATION.cff", "LICENSE.md", "pyproject.toml"):
        copy(root / name, trusted)
    copy(root / ".mise" / "config.toml", trusted / ".mise")

    # Only each reference page, since `docs/` also holds the site's own
    # dependencies once the build lands.
    for page in Page.every():
        (trusted / page.relative).parent.mkdir(exist_ok=True, parents=True)
        copy(root / page.relative, trusted / page.relative)

    return trusted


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
            "does not wait for",
            id = "gate-unwatched"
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
        ),
        param(
            "pages",
            "docs/tasks.md",
            r"Run the full local CI sweep",
            "Run the entire local CI sweep",
            "the generated block is stale",
            id = "pages-drifted"
        ),
        param(
            "pages",
            "docs/commands.md",
            r"<!-- /tidemark-commands -->",
            "<!-- rendered -->",
            "carries no <!-- tidemark-commands -->",
            id = "pages-unpaired"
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


def test_a_drifted_page_is_annotated_to_its_opening_marker(
    audit : ModuleType,
    tree  : Path
):
    """
    Asserts that the annotation a drifted page earns names the file and the
    line its opening marker sits on, which is what puts the finding beside
    the block in a pull request.
    """
    rewritten(
        tree / "docs/tasks.md",
        after  = "Run it",
        before = "Run the full local CI sweep"
    )

    assert f"file=docs/tasks.md,line={Tasks().line}" in "\n".join(audit.pages())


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


def test_pages_read_as_current_on_an_untouched_tree(audit: ModuleType, tree: Path):
    """
    Asserts that both reference pages hold what their generators render over
    a scratch copy of the repository, so the drift cases above fail for the
    reason each one names rather than because the copy renders differently.
    """
    assert list(audit.pages()) == []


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
