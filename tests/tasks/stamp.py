"""
Pins that the `repo:stamp` task runs `repo:verify` once per tree on disk,
toolchain, platform, and day, skipping a run whose key a passing run already
recorded under `VERIFY_STAMPS` or `.cache/verify`.

Each run reads the task's own file from a scratch repository, behind a
stand-in for `mise` that prints the toolchain and each task it runs, exiting
with `VERIFY_EXIT` on the run.
"""

from collections.abc import Mapping
from common.hooks    import ROOT
from common.tasks    import Placer, Repository
from os              import environ
from pathlib         import Path
from pytest          import MonkeyPatch, TempPathFactory, fixture, mark, param
from subprocess      import CompletedProcess, run

pytestmark = mark.reads(".mise/lib/git.sh", ".mise/tasks/repo/stamp")

MISE = """case "$1" in
  --version) echo "2026.11.4 macos-arm64" ;;
  ls) echo "python 3.15.2 ~/config.toml 3.15.2" ;;
  run) echo "ran $2"; exit "${VERIFY_EXIT:-0}" ;;
esac
"""


def stamped(cwd: Path) -> CompletedProcess:
    """
    Runs the task from `cwd`, with `MISE_PROJECT_ROOT` naming `ROOT` so the
    task reaches the library it sources.
    """
    return run(
        [ROOT / ".mise/tasks/repo/stamp"],
        capture_output = True,
        cwd            = cwd,
        env            = environ | {"MISE_PROJECT_ROOT": str(ROOT)},
        text           = True
    )


@fixture
def checkout(
    monkeypatch : MonkeyPatch,
    placed      : Placer,
    repository  : Repository
) -> Repository:
    """
    Commits one file on top of `repository` and places the `mise` stand-in.
    """
    monkeypatch.delenv("VERIFY_STAMPS", raising=False)
    placed(MISE, "mise")
    repository.committed({"src/code.py": "VALUE = 1\n"})

    return repository


@mark.parametrize(
    ("change", "reran"),
    [
        param({}, False, id="unchanged"),
        param({"src/code.py": "VALUE = 2\n"}, True, id="edited"),
        param({"src/new.py": "VALUE = 3\n"}, True, id="untracked"),
        param({"src/code.py": None}, True, id="removed"),
        param({".cache/other": "held\n"}, False, id="ignored")
    ]
)
def test_a_passing_sweep_holds_its_tree(
    change   : Mapping[str, str | None],
    checkout : Repository,
    reran    : bool
):
    """
    Pins that a second run skips the sweep exactly where the tree on disk
    still matches the one the passing run recorded.
    """
    assert stamped(checkout.root).stdout == "ran repo:verify\n"
    checkout.written(change)

    assert stamped(checkout.root).stdout.startswith("ran repo:verify") == reran


def test_a_clone_of_the_same_commit_reads_the_shared_record(
    checkout         : Repository,
    monkeypatch      : MonkeyPatch,
    tmp_path_factory : TempPathFactory
):
    """
    Pins that a fresh clone of a commit a passing sweep recorded under
    `VERIFY_STAMPS` skips its own sweep.
    """
    monkeypatch.setenv("VERIFY_STAMPS", str(tmp_path_factory.mktemp("stamps")))
    stamped(checkout.root)
    clone = tmp_path_factory.mktemp("clone") / "repo"
    run(["git", "clone", "--quiet", checkout.root, clone], check=True)

    assert stamped(clone).stdout.startswith("A passing run at ")


def test_a_failed_sweep_records_nothing(checkout: Repository, monkeypatch: MonkeyPatch):
    """
    Pins that a failing sweep fails the task and leaves the next run to
    sweep again.
    """
    monkeypatch.setenv("VERIFY_EXIT", "1")
    assert stamped(checkout.root).returncode == 1
    monkeypatch.setenv("VERIFY_EXIT", "0")

    assert stamped(checkout.root).stdout == "ran repo:verify\n"


def test_an_edit_in_the_second_of_the_index_reruns_the_sweep(checkout: Repository):
    """
    Pins that a same-size edit made in the second git last wrote the index
    still reaches the tree, so the sweep runs again.
    """
    assert stamped(checkout.root).stdout == "ran repo:verify\n"
    checkout.rewritten({"src/code.py": "VALUE = 2\n"})

    assert stamped(checkout.root).stdout == "ran repo:verify\n"
