"""
Pins that mise puts each command under `.mise/bin/` on the path of a
command it runs, and that each passes every argument it receives to `uv
run --exact --locked` on the program of its name in the `.venv` of the
checkout holding it, whatever directory it runs from, each being a copy of
`.mise/bin/tidemark`.
"""

from common.hooks import ROOT
from os           import pathsep
from pathlib      import Path
from pytest       import MonkeyPatch, mark
from subprocess   import run

from tidemark.repo.tree import Tree


@mark.parametrize("name", ["prose", "pytest", "tidemark"])
def test_mise_puts_each_script_on_the_path_of_a_command_it_runs(name: str):
    """
    Asserts that a command `mise x` runs from a directory below the root of
    the checkout finds `name` at `.mise/bin/<name>`, in the directory the
    `_.path` of `.mise/config.toml` names relative to the checkout rather
    than to the working directory, ahead of any program of that name the
    machine already holds.
    """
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
    monkeypatch : MonkeyPatch,
    name        : str,
    tmp_path    : Path
):
    """
    Asserts that the script named `name`, started from a directory outside
    the checkout, runs `uv run --exact --locked` on the program of the
    same name in the `.venv` of the checkout holding it, followed by each
    argument as it was given, a word holding a space included.
    """
    uv = tmp_path / "uv"
    uv.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n', encoding="utf-8")
    uv.chmod(0o755)
    monkeypatch.setenv("PATH", str(tmp_path), prepend=pathsep)

    started = run(
        [ROOT / ".mise/bin" / name, "fetch", "two words"],
        capture_output = True,
        check          = True,
        cwd            = tmp_path,
        text           = True
    ).stdout.splitlines()

    assert started[:4] == ["run", "--exact", "--locked", "--project"]
    assert [Path(word).resolve() for word in started[4:6]] == [
        ROOT,
        ROOT / ".venv/bin" / name
    ]
    assert started[6:] == ["fetch", "two words"]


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
