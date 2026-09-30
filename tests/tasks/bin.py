"""
Pins that mise puts `.mise/bin/tidemark` on the path of a command it runs,
and that the script passes every argument it receives to `uv run --exact
--locked` in the checkout holding it, whatever directory it runs from.
"""

from common.hooks import ROOT
from os           import pathsep
from pathlib      import Path
from pytest       import MonkeyPatch
from subprocess   import run


def test_mise_puts_the_script_on_the_path_of_a_command_it_runs():
    """
    Asserts that a command `mise x` runs from a directory below the root of
    the checkout finds `tidemark` at `.mise/bin/tidemark`, in the directory
    the `_.path` of `.mise/config.toml` names relative to the checkout
    rather than to the working directory.
    """
    found = run(
        ["mise", "x", "--", "sh", "-c", "command -v tidemark"],
        capture_output = True,
        check          = True,
        cwd            = ROOT / "src",
        text           = True
    )

    assert found.stdout.strip() == str(ROOT / ".mise/bin/tidemark")


def test_the_script_passes_every_argument_to_a_locked_run_in_its_checkout(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the script, started from a directory outside the checkout,
    runs `uv run --exact --locked` on the `tidemark` command in the checkout
    holding it, followed by each argument as it was given, a word holding a
    space included.
    """
    uv = tmp_path / "uv"
    uv.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n', encoding="utf-8")
    uv.chmod(0o755)
    monkeypatch.setenv("PATH", str(tmp_path), prepend=pathsep)

    started = run(
        [ROOT / ".mise/bin/tidemark", "fetch", "two words"],
        capture_output = True,
        check          = True,
        cwd            = tmp_path,
        text           = True
    ).stdout.splitlines()

    assert started[:4] == ["run", "--exact", "--locked", "--project"]
    assert Path(started[4]).resolve() == ROOT
    assert started[5:] == ["tidemark", "fetch", "two words"]
