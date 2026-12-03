"""
Pins that mise puts each command under `.mise/bin/` on the path of a
command it runs, and that each passes every argument it receives to `uv
run --exact --locked` on the program of its name in the `.venv` of the
checkout holding it, whatever directory it runs from, each being a copy
of `.mise/bin/tidemark`, and that `py:test` run through it prints only the
progress, the seed, and the summary of `pytest`.
"""

from common.hooks import ROOT
from common.tasks import Placer
from os           import environ, pathsep
from pathlib      import Path
from pytest       import MonkeyPatch, mark
from re           import search
from subprocess   import PIPE, STDOUT, run

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads(".mise", "src/tidemark/tooling/startup")


@mark.parametrize("name", ["prose", "pytest", "tidemark"])
def test_mise_puts_each_script_on_the_path_of_a_command_it_runs(
    monkeypatch : MonkeyPatch,
    name        : str,
    tmp_path    : Path
):
    """
    Asserts that a command `mise x` runs from a directory below the root of
    the checkout finds `name` at `.mise/bin/<name>`, in the directory the
    `_.path` of `.mise/config.toml` names relative to the checkout rather
    than to the working directory, ahead of any program of that name the
    machine already holds. `MISE_SHIMS_DIR` and `MISE_SYSTEM_SHIMS_DIR` name
    a directory outside the caller's path, since mise keeps every folder
    ahead of either shims folder on that path in front of `.mise/bin`.
    """
    monkeypatch.setenv("MISE_SHIMS_DIR", str(tmp_path))
    monkeypatch.setenv("MISE_SYSTEM_SHIMS_DIR", str(tmp_path))

    found = run(
        ["mise", "x", "--", "sh", "-c", f"command -v {name}"],
        capture_output = True,
        check          = True,
        cwd            = ROOT / "src",
        text           = True
    )

    assert found.stdout.strip() == str(ROOT / ".mise/bin" / name)


@mark.parametrize("name", ["prose", "pytest", "tidemark"])
def test_each_script_passes_every_argument_to_a_locked_run_of_its_program(
    name     : str,
    placed   : Placer,
    tmp_path : Path
):
    """
    Asserts that the script named `name`, started from a directory outside
    the checkout, runs `uv run --exact --locked --quiet` on the program of
    the same name in the `.venv` of the checkout holding it, followed by
    each argument as it was given, a word holding a space included.
    """
    placed('printf "%s\\n" "$@"\n', "uv")

    started = run(
        [ROOT / ".mise/bin" / name, "fetch", "two words"],
        capture_output = True,
        check          = True,
        cwd            = tmp_path,
        text           = True
    ).stdout.splitlines()

    assert started[:4] == ["run", "--exact", "--locked", "--project"]
    assert [Path(word).resolve() for word in started[4:7:2]] == [
        ROOT,
        ROOT / ".venv/bin" / name
    ]
    assert (started[5], started[7:]) == ("--quiet", ["fetch", "two words"])


def test_every_command_under_the_folder_is_a_copy_of_the_one_script(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that each script `Tree.scripts` finds under `.mise/bin/`
    is a regular file, not a link, holding the same bytes as
    `.mise/bin/tidemark`.
    """
    monkeypatch.chdir(ROOT)

    assert {(path.is_symlink(), path.read_bytes()) for path in Tree().scripts} == {
        (False, Path(".mise/bin/tidemark").read_bytes())
    }


def test_the_suite_prints_its_progress_seed_and_summary_alone(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `py:test` prints the progress, the seed, and the summary
    of `pytest`, leaving out the command line `mise` prints for a task, the
    lines `uv` prints as it builds the environment, and the header `pytest`
    opens on, under the `uv` running this suite, which `UV` names, ahead of
    every other on the path.
    """
    monkeypatch.setenv("PATH", str(Path(environ["UV"]).parent), prepend=pathsep)
    printed = run(
        [
            "mise", "run", "--skip-deps", "--skip-tools", "py:test", "--", "-o",
            f"cache_dir={tmp_path}",
            (
                "tests/py/tasks/bin.py::"
                "test_every_command_under_the_folder_is_a_copy_of_the_one_script"
            )
        ],
        cwd      = ROOT,
        encoding = "utf-8",
        stderr   = STDOUT,
        stdout   = PIPE
    ).stdout

    assert search(r"(?m)^tests/py/tasks/bin\.py \.\s+\[100%\]$", printed), printed
    assert search(r"(?m)^Using --randomly-seed=\d+$", printed), printed
    assert search(r"(?m)^=+ 1 passed", printed), printed
    assert not search(
        r"(?m)^(\[py:test\] |platform |rootdir: |Using CPython|Installed \d+)",
        printed
    ), printed
