"""
Pins that the `site:lint` task checks each script's canonical class names
once per content, in a second `oxlint` pass over the files it has not yet
passed, that a change to the lint environment checks every file again, that
a failed pass leaves nothing recorded as passed, and that a file deleted
from the working tree without staging the deletion leaves the keys of the
files after it intact.

The cases run the task in a scratch repository behind stand-ins for `oxlint`
and `stylelint`, which print the arguments they receive and exit with the
status the case sets.
"""

from collections.abc import Callable
from common.hooks    import ROOT
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark
from subprocess      import CompletedProcess, run

pytestmark  = mark.reads(".mise/tasks/site/lint")
type Linter = Callable[..., CompletedProcess]
CONFIG      = "docs/.vitepress/config/.oxlintrc.json"
LOG         = ".cache/calls"
RULES       = (
    '{"jsPlugins": [], "settings": {}, "overrides": [{"files": ["**"], '
    '"rules": {"better-tailwindcss/enforce-canonical-classes": "error", '
    '"x": "error"}}]}'
)
TOOL = (
    "#!/bin/sh\n"
    'case "$1" in --version) echo 1.0; exit 0;; esac\n'
    'echo "$0 $*" >> "$LOG"\n'
    'case "$*" in *canonical.json*) exit "${STATUS:-0}";; esac\n'
)


@fixture
def linted(monkeypatch: MonkeyPatch, tmp_path: Path) -> Linter:
    """
    Builds a scratch repository holding three scripts, a configuration, and
    the two stand-ins under `docs/node_modules/.bin`, and returns a runner of
    the task from its root.
    """
    for name in ("oxlint", "stylelint"):
        stand = tmp_path / "docs/node_modules/.bin" / name
        stand.parent.mkdir(exist_ok=True, parents=True)
        stand.write_text(TOOL)
        stand.chmod(0o755)

    (tmp_path / CONFIG).parent.mkdir(parents=True)
    (tmp_path / CONFIG).write_text(RULES)
    (tmp_path / "bun.lock").write_text("")
    for name in ("a", "b", "c"):
        (tmp_path / f"docs/.vitepress/{name}.ts").write_text(f"{name}\n")
    (tmp_path / ".cache").mkdir()
    (tmp_path / "docs/kit").mkdir()
    run(["git", "init", "-q"], check=True, cwd=tmp_path)
    run(["git", "add", "-A"], check=True, cwd=tmp_path)
    monkeypatch.setenv("LOG", str(tmp_path / LOG))
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)

    return lambda: run(
        [ROOT / ".mise/tasks/site/lint"],
        capture_output = True,
        cwd            = tmp_path,
        text           = True
    )


def canonical(root: Path) -> list[str]:
    """
    Lists the files each canonical pass received, in order, one entry per
    pass.
    """
    calls = (root / LOG).read_text().splitlines() if (root / LOG).exists() else []
    return [call for call in calls if "canonical.json" in call]


def test_a_change_to_the_environment_checks_every_file_again(
    linted   : Linter,
    tmp_path : Path
):
    """
    Pins that a change to the lint configuration sends every file through
    the canonical pass.
    """
    linted()
    (tmp_path / CONFIG).write_text(RULES.replace('"x"', '"y"'))
    run(["git", "add", "-A"], check=True, cwd=tmp_path)
    linted()

    last = canonical(tmp_path)[-1]

    assert all(f"docs/.vitepress/{name}.ts" in last for name in "abc")


def test_a_failed_canonical_pass_records_nothing(
    linted      : Linter,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Pins that a failing canonical pass fails the task and leaves its files
    to the next run's canonical pass.
    """
    monkeypatch.setenv("STATUS", "1")

    assert linted().returncode == 1

    monkeypatch.setenv("STATUS", "0")

    assert linted().returncode == 0
    assert len(canonical(tmp_path)) == 2


def test_a_second_run_leaves_the_passed_files_unchecked(linted: Linter, tmp_path: Path):
    """
    Pins that a run over unchanged files runs the canonical pass once, on
    the first run, and not again.
    """
    assert linted().returncode == 0
    assert linted().returncode == 0
    assert len(canonical(tmp_path)) == 1


def test_an_edited_file_alone_is_checked_again(linted: Linter, tmp_path: Path):
    """
    Pins that the canonical pass of a run after one edit receives that file
    alone.
    """
    linted()
    (tmp_path / "docs/.vitepress/b.ts").write_text("edited\n")
    linted()

    passes = canonical(tmp_path)

    assert len(passes) == 2
    assert passes[1].endswith("docs/.vitepress/b.ts")


def test_an_unstaged_deletion_leaves_a_longer_path_checked(
    linted   : Linter,
    tmp_path : Path
):
    """
    Pins that deleting a tracked script without staging the deletion
    still sends a script whose path extends the deleted one's through the
    canonical pass.
    """
    (tmp_path / "docs/.vitepress/a.tsx").write_text("a\n")
    (tmp_path / "docs/.vitepress/a.ts").unlink()
    linted()

    assert "docs/.vitepress/a.tsx" in canonical(tmp_path)[0]


def test_an_unstaged_deletion_leaves_the_later_keys_intact(
    linted   : Linter,
    tmp_path : Path
):
    """
    Pins that deleting a tracked script without staging the deletion still
    sends a later edit of another script through the canonical pass.
    """
    (tmp_path / "docs/.vitepress/a.ts").unlink()
    linted()
    (tmp_path / "docs/.vitepress/c.ts").write_text("edited\n")
    linted()

    passes = canonical(tmp_path)

    assert len(passes) == 2
    assert passes[1].endswith("docs/.vitepress/c.ts")
