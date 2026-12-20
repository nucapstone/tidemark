"""
Pins what `Clone` runs to clone a checkout or a tag, the caches it links the
clone to, the scratch it junks, and the environment each step inside a clone
runs under, with every `git` command answered by `pytest-subprocess`.
"""

from common.tasks      import TreeWriter
from os                import pathsep
from pathlib           import Path
from pytest            import MonkeyPatch, mark, param
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from sysconfig import get_path

from tidemark.tooling.repo.clones import Clone

CLONE   = ["git", "clone", "--quiet", "--shared", ".", FakeProcess.any(max=1, min=1)]
SCRIPTS = get_path("scripts")


def test_a_clone_of_a_checkout_carries_its_changes_and_untracked_files(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tree        : TreeWriter
):
    """
    Asserts that cloning a checkout lays its uncommitted changes over the
    clone through `git apply` and copies each untracked file into place.
    """
    from tidemark.sources.storage       import atomic
    from tidemark.sources.storage.store import Store

    recovered = []
    def recover(journal: Path):
        assert Store.repository() in atomic.HELD.directories
        assert not fp.calls
        recovered.append(journal)

    monkeypatch.setattr(atomic, "recover", recover)
    tree("notes/kept.txt", "untracked\n")
    fp.register(CLONE)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"diff --git a/x b/x\n")
    fp.register(["git", "-C", fp.any(max=1, min=1), "apply"])
    fp.register(
        ["git", "ls-files", "--exclude-standard", "--others", "-z"],
        stdout = "notes/kept.txt\0"
    )

    clone = Clone.checkout(Path("clone"))
    assert recovered == [Store.cache("publications") / "pending.json"]

    assert (clone.path / "notes/kept.txt").read_text(encoding="utf-8") == "untracked\n"
    assert [call[1:3] for call in fp.calls] == [
        ["clone", "--quiet"],
        ["diff", "--binary"],
        ["-C", "clone"],
        ["ls-files", "--exclude-standard"]
    ]


def test_a_clone_of_a_checkout_holding_no_change_applies_nothing(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that cloning a checkout holding no uncommitted change and no
    untracked file runs no `git apply` over the clone.
    """
    fp.register(CLONE)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"")
    fp.register(["git", "ls-files", "--exclude-standard", "--others", "-z"])

    assert Clone.checkout(tmp_path / "clone").path == tmp_path / "clone"
    assert [call[1] for call in fp.calls] == ["clone", "diff", "ls-files"]


def test_a_clone_standing_from_an_earlier_run_is_brought_back_to_the_checkout_s_head(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that cloning a checkout into a clone that already stands fetches
    the commit the checkout heads into it, resets it there, and clears what
    an earlier run laid over it before laying the checkout's changes over it
    again, cloning nothing.
    """
    (tmp_path / "clone").mkdir()
    fp.register(["git", "-C", str(tmp_path / "clone"), fp.any()], occurrences=3)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"")
    fp.register(["git", "ls-files", "--exclude-standard", "--others", "-z"])

    Clone.checkout(tmp_path / "clone")

    assert [call[3] if call[1] == "-C" else call[1] for call in fp.calls] == [
        "fetch", "reset", "clean", "diff", "ls-files"
    ]


@mark.parametrize(
    "held, expected",
    [
        param(False, ["fetch", "clone", "-C"], id="a tag not yet cloned"),
        param(True, [], id="a tag whose clone stands from an earlier replay")
    ]
)
def test_a_tag_is_cloned_once_at_its_commit(
    expected : list[str],
    fp       : FakeProcess,
    held     : bool,
    tmp_path : Path
):
    """
    Asserts that a tag is fetched from `origin` and cloned at its commit,
    detached, where no clone stands at the path, and that a clone standing
    there is read as it is.
    """
    if held:
        (tmp_path / "1.1.0").mkdir()
    fp.register(["git", "fetch", "--quiet", "origin", "tag", "1.1.0", "--no-tags"])
    fp.register(CLONE)
    fp.register(
        ["git", "-C", fp.any(max=1, min=1), "checkout", "--quiet", "--detach", "1.1.0"]
    )

    Clone.tagged(tmp_path / "1.1.0", "1.1.0")

    assert [call[1] for call in fp.calls] == expected


def test_each_shared_cache_links_to_the_checkout_s_own(tree: TreeWriter):
    """
    Asserts that each cache a clone shares is a link from the clone's
    `.cache/` to the checkout's folder it pairs with, created in the
    checkout where it is missing, and that linking again keeps the link.
    """
    tree("clone/.keep", "")
    clone  = Clone(path=Path("clone").resolve())
    caches = {
        "oci"      : Path.cwd() / ".cache" / "oci",
        "previews" : Path.cwd() / ".cache" / "previews" / "1.1.0"
    }

    clone.shared(caches)
    clone.shared({"oci": caches["oci"]})

    assert {
        cache: ((clone.path / ".cache" / cache).readlink(), kept.is_dir())
        for cache, kept in caches.items()
    } == {cache: (kept, True) for cache, kept in caches.items()}


@mark.parametrize(
    "held, cards",
    [param(False, ["drawn"], id="moved"), param(True, ["kept"], id="removed")]
)
def test_a_cache_the_clone_held_moves_to_the_checkout_or_is_removed(
    cards : list[str],
    held  : bool,
    tree  : TreeWriter
):
    """
    Asserts that a cache folder a clone held before sharing it moves to the
    checkout's place where the checkout holds none, and otherwise gives way
    to the link, leaving the checkout's folder as it stood.
    """
    tree("clone/.cache/previews/drawn", "")
    kept = Path.cwd() / ".cache" / "previews"

    if held:
        tree(".cache/previews/kept", "")

    clone = Clone(path=Path("clone").resolve())
    clone.shared({"previews": kept})

    assert (
        (clone.path / ".cache" / "previews").readlink(),
        sorted(path.name for path in kept.iterdir())
    ) == (kept, cards)


def test_the_scratch_is_junked_however_the_block_ends():
    """
    Asserts that the scratch a block opens sits under `Clone.scratch` and is
    renamed to end in `.junk` once the block ends, even where it raises.
    """
    try:
        with Clone.junked("tidemark-test.") as scratch:
            assert scratch.parent == Clone.scratch()
            raise RuntimeError
    except RuntimeError:
        pass

    assert not scratch.exists()
    assert Path(f"{scratch}.junk").is_dir()


@mark.parametrize(
    "returncodes, passed, ran",
    [
        param((0, 0), True, 2, id="every step passes"),
        param((1, 0), False, 1, id="a step fails, so the next never runs")
    ]
)
def test_the_steps_run_in_turn_and_stop_at_the_first_that_fails(
    fp          : FakeProcess,
    passed      : bool,
    ran         : int,
    returncodes : tuple[int, int],
    tmp_path    : Path
):
    """
    Asserts that each step runs inside the clone in turn, writing what it
    prints into the log, and that the first to fail stops the rest.
    """
    steps = [["mise", "run", "first"], ["mise", "run", "second"]]
    for step, returncode in zip(steps, returncodes, strict=True):
        fp.register(step, returncode=returncode, stdout=f"{step[-1]} ran\n")

    log = tmp_path / "logs" / "steps.log"

    assert Clone(path=tmp_path).ran(log, steps) is passed
    assert log.read_text(encoding="utf-8").splitlines() == [
        f"{step[-1]} ran" for step in steps[:ran]
    ]


@mark.parametrize(
    "name, inherited, expected",
    [
        *(
            param(name, "set", None, id=f"{name}, which uv run sets")
            for name in sorted(Clone.uv_run)
        ),
        param(
            "PATH",
            pathsep.join([SCRIPTS, "/usr/bin", SCRIPTS]),
            "/usr/bin",
            id = "the scripts folder uv run puts first on PATH"
        ),
        param("__MISE_DIFF", "diff", "diff", id="the diff a nested mise takes back"),
        param(
            "PYTHONPYCACHEPREFIX",
            "/checkout/.cache/pycache",
            "/checkout/.cache/pycache",
            id = "a value mise set for the checkout"
        )
    ]
)
def test_each_step_runs_under_the_environment_mise_gave_the_task(
    expected    : str | None,
    fp          : FakeProcess,
    inherited   : str,
    monkeypatch : MonkeyPatch,
    name        : str,
    tmp_path    : Path
):
    """
    Asserts that each step inside a clone takes the task's environment
    without what `uv run` set to start the task in the checkout's `.venv`,
    trusting the clone's config, while every variable mise set reaches the
    step as the task received it, so the mise inside the clone takes back
    the checkout's activation through `__MISE_DIFF` itself.
    """
    monkeypatch.setenv(name, inherited)
    ran: list[FakePopen] = []
    fp.register(["mise", "run", "repo:verify"], callback=ran.append)

    Clone(path=tmp_path).ran(tmp_path / "step.log", [["mise", "run", "repo:verify"]])

    (step,) = ran
    assert step.kwargs["cwd"] == tmp_path
    assert step.kwargs["env"].get(name) == expected
    assert step.kwargs["env"]["MISE_TRUSTED_CONFIG_PATHS"] == str(tmp_path)
    assert step.kwargs["env"]["MISE_CEILING_PATHS"] == str(tmp_path.parent)
