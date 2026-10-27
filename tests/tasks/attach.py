"""
Pins the commands the attach task runs, covering each fetch a `Pack` names,
run once and before the pack, the schedule's check after the pack, the site
the `🌊 Pages` workflow built from `main`'s head, every file of each tar it
deletes from the draft before it uploads the files the pack wrote, and the
checkout, the release, the fetch, the pack, the check, or the missing site
it stops on, with every command answered by `pytest-subprocess`, so no test
reaches GitHub or a source. The commands a run sends are compared against a
plain snapshot under `fixtures/attach/`, so a change to what the task sends
GitHub reads as a diff.
"""

from collections.abc   import Callable
from common.hooks      import ROOT
from common.tasks      import HEAD, Header, Lister, TaskLoader, transcribed
from pathlib           import Path
from pytest            import CaptureFixture, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from re               import sub
from shlex            import split
from subprocess       import DEVNULL, run
from syrupy.assertion import SnapshotAssertion
from types            import ModuleType

from tidemark.storage.releases import Pack
from tidemark.storage.store    import Store

type Answerer = Callable[..., None]
PACKED        = (
    "coops.tar.zst", "erddap.tar.zst", "geoid.tar.zst",
    "gnss.tar.zst", "swot-expert.tar.zst", "swot-l3-unsmoothed.tar.zst",
    "swot-unsmoothed.tar.zst.1", "swot-unsmoothed.tar.zst.2"
)
RELEASED = {
    "description" : "",
    "due_on"      : None,
    "number"      : 4,
    "title"       : "0.4"
}


@fixture
def answered(data: Store, fp: FakeProcess, headed: Header, listed: Lister) -> Answerer:
    """
    Answers every command the attach task runs through `fp`, writing the
    files `tidemark pack` writes into `data/packs/`, the Unsmoothed file's
    in two pieces.

    Returns:
        A function that registers those answers beside what `git status`
        prints, the commit `HEAD` and `origin/main` name, whether each
        release carrying `0.4.0` is a draft, the files the draft carries,
        the fetch, the pack, or the check that fails, if any, and the runs
        of `🌊 Pages` on `HEAD` and whether downloading the newest one's
        site succeeds.
    """
    data.packs.mkdir()
    for name in PACKED:
        (data.packs / name).write_bytes(name.encode())

    def answer(
        *,
        at       : str              = HEAD,
        attached : tuple[str, ...]  = (),
        built    : str              = "41\n40\n",
        changed  : str              = "",
        expired  : bool             = False,
        failing  : str | None       = None,
        releases : tuple[bool, ...] = (True,)
    ):
        """
        Registers the answer to each command the task runs, as the fixture
        sets out.
        """
        fp.register(["git", "status", "--porcelain"], stdout=changed)
        fp.register(["git", "rev-parse", "HEAD"], stdout=f"{at}\n")
        headed(HEAD)
        listed("milestones", [RELEASED])
        listed(
            "releases",
            [
                {
                    "assets"   : [
                        {"name": name, "size": 1, "state": "uploaded"}
                        for name in attached
                    ],
                    "draft"    : draft,
                    "html_url" : "u",
                    "tag_name" : "0.4.0"
                }
                for draft in releases
            ]
        )

        for command in [
            *dict.fromkeys(pack.fetch for pack in Pack),
            "mise run data:pack", "mise run data:schedule -- --check"
        ]:
            fp.register(split(command), returncode=int(command == failing))

        fp.register(["gh", "run", "list", "--commit", HEAD, fp.any()], stdout=built)
        fp.register(
            ["gh", "run", "download", "41", fp.any()],
            callback   = deployed,
            returncode = int(expired)
        )
        fp.register(
            ["gh", "release", "delete-asset", "0.4.0", fp.any(max=1, min=1), "--yes"],
            occurrences = len(attached)
        )
        fp.register(
            ["gh", "release", "upload", "0.4.0", fp.any()],
            occurrences = len(Pack) + 1
        )

    return answer


def deployed(run: FakePopen):
    """
    Writes the `artifact.tar` the `github-pages` artifact holds into the
    directory `gh run download` names in its `--dir`.
    """
    Path(run.args[run.args.index("--dir") + 1], "artifact.tar").write_bytes(b"site")


@fixture
def attach(load_task: TaskLoader) -> ModuleType:
    """
    Loads the attach task as a module.
    """
    return load_task(".mise/tasks/gha/attach.py")


@mark.parametrize(
    "attached",
    [
        param((), id="fresh"),
        param(
            (
                "coops.tar.zst", "notes.txt",
                "site.tar", "swot-unsmoothed.tar.zst.1",
                "swot-unsmoothed.tar.zst.2", "swot-unsmoothed.tar.zst.3"
            ),
            id = "replacing"
        )
    ]
)
def test_attaching_sends_the_commands_its_snapshot_holds(
    answered : Answerer,
    attach   : ModuleType,
    attached : tuple[str, ...],
    capsys   : CaptureFixture[str],
    data     : Store,
    fp       : FakeProcess,
    snapshot : SnapshotAssertion
):
    """
    Asserts that the task reads the checkout, `main`'s head, and the draft,
    runs each fetch a `Pack` names once, then the pack, then the schedule's
    check, downloads the site the newest successful run of `🌊 Pages` on
    `main`'s head built and replaces the draft's `site.tar` with it, and
    for each tar deletes every file of it the draft carries, a piece past
    the new count among them and another tar's file left alone, before it
    uploads the files the pack wrote for that tar in the order a seed reads
    them, the commands followed by the line printed for each deletion and
    each upload.
    """
    answered(attached=attached)

    attach.Attachment.read().apply()

    assert sub(
        r"\S*/tidemark-site\.\w+",
        "landing",
        transcribed(fp.calls).replace(f"{data.root}/", "data/")
        + capsys.readouterr().out
    ) == snapshot


@mark.parametrize(
    "state, refusal",
    [
        param(
            {"changed": " M pyproject.toml\n"},
            "The checkout holds uncommitted changes",
            id = "changed"
        ),
        param(
            {"at": "0b1d2e3f"},
            f"The checkout is at 0b1d2e3f rather than main's head {HEAD}",
            id = "behind"
        ),
        param({"releases": (False,)}, "0.4.0 is published", id="published"),
        param({"releases": ()}, "No release carries 0.4.0", id="no-release")
    ]
)
def test_attaching_from_another_checkout_or_to_no_draft_fetches_nothing(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess,
    refusal  : str,
    state    : dict
):
    """
    Asserts that a checkout holding an uncommitted change or sitting on
    a commit other than the one `main` heads after a fetch, and a release
    of the open milestone that is published or missing, each stop the task
    before it runs a fetch or changes the draft.
    """
    answered(**state)

    with raises(SystemExit, match=refusal):
        attach.Attachment.read()

    assert not any(command[0] == "mise" for command in fp.calls)


@mark.parametrize(
    "failing",
    [
        *(
            param(command, id=command.removeprefix("mise run "))
            for command in dict.fromkeys(pack.fetch for pack in Pack)
        ),
        param("mise run data:pack", id="pack"),
        param("mise run data:schedule -- --check", id="check")
    ]
)
def test_a_fetch_the_pack_or_the_check_failing_changes_no_file(
    answered : Answerer,
    attach   : ModuleType,
    failing  : str,
    fp       : FakeProcess
):
    """
    Asserts that a fetch exiting nonzero stops the task naming it once every
    fetch has run, without packing, that a pack exiting nonzero stops it
    without the check, and that the check exiting nonzero stops it as well,
    each before a file of the draft is deleted or uploaded.
    """
    answered(attached=("coops.tar.zst",), failing=failing)

    with raises(SystemExit, match=f"^{failing} failed, so mise run gha:attach changed"):
        attach.Attachment.read().apply()

    assert (
        not any(command[:2] == ["gh", "release"] for command in fp.calls),
        ["mise", "run", "data:pack"] in fp.calls,
        split("mise run data:schedule -- --check") in fp.calls
    ) == (
        True,
        failing in {"mise run data:pack", "mise run data:schedule -- --check"},
        failing == "mise run data:schedule -- --check"
    )


@mark.parametrize(
    "site",
    [param({"built": ""}, id="never built"), param({"expired": True}, id="expired")]
)
def test_attaching_with_no_site_built_from_mains_head_changes_no_file(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess,
    site     : dict
):
    """
    Asserts that the task stops before a file of the draft is deleted or
    uploaded where no run of `🌊 Pages` on `main`'s head succeeded, or the
    newest one's site can no longer be downloaded.
    """
    answered(attached=("coops.tar.zst",), **site)

    with raises(SystemExit, match=f"^No run of 🌊 Pages on {HEAD} kept its site"):
        attach.Attachment.read().apply()

    assert not any(command[:2] == ["gh", "release"] for command in fp.calls)


def test_attaching_stops_at_its_confirm_prompt_without_a_terminal():
    """
    Asserts that `mise run gha:attach` asks for confirmation before the task
    runs, so a run with no terminal to answer it exits 1 naming the prompt
    before it fetches anything.
    """
    ran = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "gha:attach"],
        capture_output = True,
        cwd            = ROOT,
        stdin          = DEVNULL,
        text           = True
    )

    assert (ran.returncode, "requires confirmation" in ran.stderr) == (1, True)
