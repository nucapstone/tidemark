"""
Pins that mise puts each command under `.mise/bin/` on the path of a command
it runs, ahead of a `.venv/bin` the caller's path opens on. Pins as well
that each command is a copy of `.mise/bin/tidemark` passing every argument
it receives to `uv run --exact --locked` on the program of its name in the
`.venv` of the checkout holding it, whatever directory it runs from, and
that `py:test` run through it prints only the progress, the seed, and the
summary of `pytest`.
"""

from common.hooks import ROOT
from common.tasks import Placer
from os           import environ, pathsep
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param
from re           import search
from subprocess   import PIPE, STDOUT, run

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads(".mise", "src/tidemark/tooling/startup")


@mark.parametrize(
    "command",
    [
        param(["x", "--", "sh", "-c", 'command -v "$0"'], id="x"),
        param(["run", "found"], id="task")
    ]
)
@mark.parametrize("name", ["prose", "pytest", "tidemark"])
@mark.parametrize("behind", ["shims", "unrelated"])
def test_mise_puts_each_script_on_the_path_of_a_command_it_runs(
    behind      : str,
    command     : list[str],
    monkeypatch : MonkeyPatch,
    name        : str,
    tmp_path    : Path
):
    """
    Asserts that a command finds `name` at `.mise/bin/<name>` where `mise x`
    or a task, started from a directory below the root of the checkout, runs
    it. The `_.path` of `.mise/config.toml` names that directory relative
    to the checkout rather than to the working directory. The caller's path
    opens on `.venv/bin` and then the folder `behind`, which mise reads as
    its shims folder in one case and as an ordinary folder in the other.
    """
    config = tmp_path / "config.toml"
    config.write_text('[tasks.found]\nrun = "command -v"\n', encoding="utf-8")
    monkeypatch.delenv("MISE_ACTIVATE_AGGRESSIVE", raising=False)
    monkeypatch.setenv("MISE_GLOBAL_CONFIG_FILE", str(config))
    monkeypatch.setenv("MISE_SHIMS_DIR", str(tmp_path / "shims"))
    monkeypatch.setenv(
        "PATH",
        pathsep.join([str(ROOT / ".venv/bin"), str(tmp_path / behind)]),
        prepend = pathsep
    )

    found = run(
        ["mise", *command, name],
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
                "tests/tasks/bin.py::"
                "test_every_command_under_the_folder_is_a_copy_of_the_one_script"
            )
        ],
        cwd      = ROOT,
        encoding = "utf-8",
        stderr   = STDOUT,
        stdout   = PIPE
    ).stdout

    assert search(r"(?m)^tests/tasks/bin\.py \.\s+\[100%\]$", printed), printed
    assert search(r"(?m)^Using --randomly-seed=\d+$", printed), printed
    assert search(r"(?m)^=+ 1 passed", printed), printed
    assert not search(
        r"(?m)^(\[py:test\] |platform |rootdir: |Using CPython|Installed \d+)",
        printed
    ), printed
