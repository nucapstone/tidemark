"""
Pins what `hooks.sweep` removes from the project's scratch and what it
keeps, the detached process it hands the removal to, the `Stop` route that
runs it, the one-issue sweep `/cleanup` runs through the `hooks:sweep` task,
and the disk advisory a session start adds once the data volume runs low.
"""

from common.hooks import Payload
from datetime     import timedelta
from os           import utime
from pathlib      import Path
from pytest       import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from subprocess   import run
from time         import time
from types        import SimpleNamespace

from hooks.paths    import Checkout
from hooks.protocol import Advice, Verdict
from hooks.sweep    import Sweep, Volume, main


@fixture
def sweep(tmp_path: Path) -> Sweep:
    """
    Builds a sweep over the scratch directory the `environment` fixture
    points `HOOKS_SCRATCH_DIR` at, beside an empty `unfiled` directory a
    case can add a spec to.
    """
    (tmp_path / "unfiled").mkdir()

    return Sweep(unfiled=tmp_path / "unfiled")


def aged(hours: float, path: Path):
    """
    Sets the access and modification times of `path` to `hours` ago.
    """
    stamp = time() - timedelta(hours=hours).total_seconds()
    utime(path, (stamp, stamp))


def entry(
    name  : str,
    sweep : Sweep,
    *,
    hours : float        = 0,
    inner : float | None = None
) -> Path:
    """
    Makes a scratch directory named `name` holding one file, the directory
    last changed `hours` ago and the file `inner` hours ago, or `hours` ago
    where `inner` is not given.
    """
    folder = sweep.root / name
    folder.mkdir()
    (folder / "notes.txt").write_text("x", encoding="utf-8")

    aged(hours if inner is None else inner, folder / "notes.txt")
    aged(hours, folder)

    return folder


@mark.parametrize(
    ("name", "hours", "inner", "stale"),
    [
        param("tidemark-47-probe.abc123.junk", 0, None, True, id="junked-just-now"),
        param("tidemark-47-probe.abc123", 4 * 24, None, True, id="idle-four-days"),
        param("tidemark-47-probe.abc123", 2 * 24, None, False, id="idle-two-days"),
        param("tidemark-47-probe.abc123", 4 * 24, 1, False, id="file-inside-changed"),
        param("tidemark-47-probe.abc123", 0, None, False, id="in-use")
    ]
)
def test_the_sweep_removes_a_junked_or_idle_entry(
    hours : float,
    inner : float | None,
    name  : str,
    stale : bool,
    sweep : Sweep
):
    """
    Asserts that the sweep removes an entry renamed to end in `.junk` at
    once, and any other entry only once neither it nor the file directly
    inside it has changed for three days.
    """
    folder = entry(
        hours = hours,
        inner = inner,
        name  = name,
        sweep = sweep
    )

    assert (folder in sweep.stale) is stale


def test_a_checkout_with_no_workspace_is_never_measured(monkeypatch: MonkeyPatch):
    """
    Asserts that a checkout with no workspace above it, such as a clone on a
    CI runner, reads as having room whatever its disk holds.
    """
    monkeypatch.setattr(
        "hooks.sweep.disk_usage",
        lambda path: SimpleNamespace(free=0)
    )

    assert Volume(checkout=Checkout(root=Path("/tmp/plain-clone"))).low is False


def test_a_draft_file_is_swept_like_a_directory(sweep: Sweep):
    """
    Asserts that a PR body draft, which is a single file rather than
    a directory, is removed once junked or once four days pass with it
    unchanged, both by the sweep a turn runs and by the detached process.
    """
    idle   = sweep.root / "tidemark-47-pr-body.abc123"
    junked = sweep.root / "tidemark-47-pr-body.def456.junk"

    for draft in (idle, junked):
        draft.write_text("body", encoding="utf-8")
    aged(4 * 24, idle)

    assert sweep.stale == [idle, junked]

    sweep.settled([idle, junked])

    assert (idle.exists(), junked.exists()) == (False, False)


@mark.parametrize(
    ("inner", "left"),
    [
        param(1, True, id="a-file-deep-inside-changed-an-hour-ago"),
        param(4 * 24, False, id="nothing-inside-changed-for-four-days")
    ]
)
def test_the_detached_removal_reads_the_whole_entry(
    inner : float,
    left  : bool,
    sweep : Sweep
):
    """
    Asserts that the detached process keeps an entry whose top level has sat
    unchanged for four days while a file deep inside it changed an hour ago,
    stamping the entry so the next sweep reads it as recent, and removes one
    holding no recent file.
    """
    folder = entry("tidemark-47-clone.abc123", sweep, hours=4 * 24)
    deep   = folder / "repo" / "src"
    deep.mkdir(parents=True)
    (deep / "edited.py").write_text("x", encoding="utf-8")
    aged(inner, deep / "edited.py")

    for path in (deep, deep.parent, folder):
        aged(4 * 24, path)

    assert folder in sweep.stale

    sweep.settled([folder])

    assert (folder.exists(), folder in sweep.stale) == (left, False)


def test_the_detached_removal_runs_as_its_own_process(monkeypatch: MonkeyPatch):
    """
    Asserts that the command `Sweep.clear` starts removes an entry ending
    in `.junk` when it runs as a process of its own on the import path
    `hook.sh` exports from the `[env]` block of `.mise/config.toml`. The
    test waits for that process rather than detaching it.
    """
    entry("tidemark-47-probe.abc123.junk", Sweep())
    monkeypatch.setenv("PYTHONPATH", str(Checkout.repository() / ".claude"))
    monkeypatch.setattr("hooks.sweep.Popen", run)

    Sweep().clear()

    assert Sweep().entries() == []


def test_the_end_of_a_turn_sweeps_the_scratch(monkeypatch: MonkeyPatch):
    """
    Asserts that a `Stop` payload routes to the sweep, which clears the
    stale scratch and adds nothing to the reply.
    """
    cleared = []
    monkeypatch.setattr(Sweep, "clear", lambda self: cleared.append(self.root))
    payload = Payload({"hook_event_name": "Stop", "session_id": "s1"})

    assert (payload.route, payload.verdict(), cleared) == (
        "sweep",
        Verdict(),
        [Sweep.scratch()]
    )


def test_the_issue_sweep_clears_its_entries_whatever_their_age(sweep: Sweep):
    """
    Asserts that the sweep `/cleanup` runs for one issue removes each of
    its entries, however recently it changed, while keeping one in use and
    leaving another issue's entry alone.
    """
    cleared = entry("tidemark-47-probe.abc123", sweep, hours=2)
    junked  = entry("tidemark-47-clone.abc123.junk", sweep)
    busy    = entry("tidemark-47-live.abc123", sweep)
    other   = entry("tidemark-48-probe.abc123", sweep, hours=2)

    assert list(sweep.swept("47")) == [
        f"clear  {junked}",
        f"busy   {busy}",
        f"clear  {cleared}"
    ]
    assert [path.exists() for path in (cleared, junked, busy, other)] == [
        False, False, True, True
    ]


def test_the_largest_entries_are_measured_and_what_the_sweep_removes_left_out(
    sweep    : Sweep,
    tmp_path : Path
):
    """
    Asserts that the disk advisory lists the scratch entries it names
    largest first and leaves out an entry ending in `.junk`, which the sweep
    run at the same session start is already removing.
    """
    large = entry("tidemark-47-clone.abc123", sweep)
    small = entry("tidemark-47-probe.abc123", sweep)
    (large / "pack").write_bytes(bytes(2**20))
    entry("tidemark-47-old.abc123.junk", sweep)
    volume = Volume(checkout=Checkout(root=tmp_path / "plain-clone"), sweep=sweep)

    assert [path for _, path in volume.largest] == [large, small]
    assert volume.largest[0][0] >= 2**20


def test_the_removal_leaves_every_path_outside_the_scratch(
    sweep    : Sweep,
    tmp_path : Path
):
    """
    Asserts that a removal naming a path outside the scratch directory, or
    one inside it whose name does not open on `tidemark-`, removes nothing,
    while a scratch entry and a scratch file are both removed.
    """
    kept    = [entry("other-probe.abc123", sweep), tmp_path / "unfiled"]
    removed = [
        entry("tidemark-47-probe.abc123", sweep),
        sweep.root / "tidemark-47-pr-body.x"
    ]
    removed[1].write_text("draft", encoding="utf-8")

    sweep.removed([*kept, *removed])

    assert [path.exists() for path in (*kept, *removed)] == [True, True, False, False]


@mark.parametrize(
    ("argv", "printed"),
    [
        param(["47"], "clear  {folder}\n", id="one-issue"),
        param(["--remove", "{folder}"], "", id="named-removal")
    ]
)
def test_the_sweep_runs_as_a_module(
    argv        : list[str],
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    printed     : str,
    workspace   : Path
):
    """
    Asserts that the module clears one issue's scratch, printing a line per
    entry, and removes the paths named after `--remove`, which is how the
    detached process `Sweep.clear` starts runs it.
    """
    folder = entry("tidemark-47-probe.abc123", Sweep(), hours=4 * 24)
    monkeypatch.setattr(
        "hooks.sweep.argv",
        ["sweep", *(arg.format(folder=folder) for arg in argv)]
    )

    main()

    assert (capsys.readouterr().out, folder.exists()) == (
        printed.format(folder=folder),
        False
    )


def test_the_removal_takes_a_link_and_leaves_what_it_names(
    sweep    : Sweep,
    tmp_path : Path
):
    """
    Asserts that a junked scratch entry that is a symbolic link to a
    directory is removed as the link alone, leaving that directory and every
    file in it in place.
    """
    (tmp_path / "unfiled" / "spec.md").write_text("x", encoding="utf-8")
    link = sweep.root / "tidemark-47-link.abc123.junk"
    link.symlink_to(tmp_path / "unfiled")

    sweep.settled([link])

    assert (link.is_symlink(), (tmp_path / "unfiled" / "spec.md").exists()) == (
        False, True
    )


@mark.parametrize(
    "cited",
    [
        param("tidemark-47-evidence.abc123", id="named-before-the-rename"),
        param("tidemark-47-evidence.abc123.junk", id="named-after-the-rename")
    ]
)
def test_the_sweep_keeps_an_entry_a_spec_cites(cited: str, sweep: Sweep):
    """
    Asserts that an entry a spec under `unfiled` names stays once its
    session has renamed it to end in `.junk`, whether the spec names it
    before that rename or after.
    """
    (sweep.unfiled / "spec.md").write_text(f"See `/tmp/{cited}`.\n", encoding="utf-8")
    folder = entry("tidemark-47-evidence.abc123.junk", sweep)

    assert (sweep.stale, sweep.kept(folder)) == ([], "cited")


def test_the_sweep_hands_the_removal_to_a_detached_process(
    monkeypatch : MonkeyPatch,
    sweep       : Sweep
):
    """
    Asserts that clearing the scratch starts one detached process naming
    each stale entry, and starts none where nothing is stale.
    """
    started = []
    monkeypatch.setattr(
        "hooks.sweep.Popen",
        lambda argv, **options: started.append((argv, options["start_new_session"]))
    )

    sweep.clear()
    folder = entry("tidemark-47-probe.abc123.junk", sweep)
    sweep.clear()

    assert [(argv[1:], detached) for argv, detached in started] == [
        (["-m", "hooks.sweep", "--remove", str(folder)], True)
    ]


@mark.parametrize(
    ("free", "advice"),
    [
        param(-1, ("session", "disk"), id="under-the-floor"),
        param(0, ("session",), id="at-the-floor")
    ]
)
def test_a_session_on_a_full_volume_is_told_what_to_clear(
    advice      : tuple[str, ...],
    free        : int,
    linked      : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a session starting on a volume with less free space than
    the floor gets the disk advisory, naming each worktree's build folder
    without measuring it, while one with exactly the floor free does not.
    """
    build = linked / "worktrees" / "24-slug" / ".venv"
    build.mkdir(parents=True)
    (build / "lib.so").write_bytes(bytes(2048))
    floor = Advice.declared().scratch.floor_bytes
    monkeypatch.setattr(
        "hooks.sweep.disk_usage",
        lambda path: SimpleNamespace(free=floor + free)
    )

    verdict = Payload.session("startup").verdict()

    assert verdict.advice == advice
    assert verdict.details == (
        {"disk": f"The worktrees hold the build folders `{build}`."}
        if "disk" in advice
        else {}
    )


def test_the_sweep_module_refuses_a_call_naming_no_issue(monkeypatch: MonkeyPatch):
    """
    Asserts that the module stops with a message naming the call it expects
    where it is given no issue.
    """
    monkeypatch.setattr("hooks.sweep.argv", ["sweep"])

    with raises(SystemExit, match="hooks:sweep -- 47"):
        main()


def test_the_sweep_reads_only_the_projects_entries(sweep: Sweep, tmp_path: Path):
    """
    Asserts that the sweep lists neither an entry whose name does not open
    on `tidemark-` nor a symbolic link, whatever either one points at.
    """
    entry("other-probe.abc123.junk", sweep)
    (sweep.root / "tidemark-47-link.junk").symlink_to(tmp_path / "unfiled")

    assert sweep.entries() == []
