"""
Pins the commands the attach task runs, covering each fetch a `Pack` names,
run once and before the pack, each file of each tar it keeps on the draft
read again after the pack, every other file of the tar it deletes from the
draft before it uploads the files the pack holds that the draft lacks, and
the checkout, the release, the fetch, the pack, or the publish between its
two reads it stops on, with every command answered by `pytest-subprocess`,
so no test reaches GitHub or a source. The commands a run sends are compared
against a plain snapshot under `fixtures/attach/`, so a change to what the
task sends GitHub reads as a diff.
"""

from collections.abc   import Callable, Mapping
from common.hooks      import ROOT
from common.releases   import PIECED, packed, uploaded
from common.tasks      import Drafter, HEAD, Header, TaskLoader, transcribed
from pytest            import CaptureFixture, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from shlex             import split
from subprocess        import DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from types             import ModuleType

from tidemark.storage.releases import Pack
from tidemark.storage.store    import Store

type Answerer = Callable[..., None]
RELEASED      = {
    "description" : "",
    "due_on"      : None,
    "number"      : 4,
    "title"       : "0.4"
}


@fixture
def answered(
    data    : Store,
    drafted : Drafter,
    fp      : FakeProcess,
    headed  : Header
) -> Answerer:
    """
    Answers every command the attach task runs through `fp`, writing the
    files `PIECED` names into `data/packs/` beside the record of the NOAA
    stations' tar, each holding its own name, as `packed` writes them.

    Returns:
        A function that registers those answers beside what `git status`
        prints, the commit `HEAD` and `origin/main` name, whether each
        release carrying `0.4.0` is a draft as the task reads it before the
        fetches and again after the pack, carrying no file at the first read
        and at the second each file `attached` names, uploaded with the
        digest of the file of its name in `data/packs/` or with the digest
        and the state a case gives it, as `uploaded` writes them, the fetch
        or the pack that fails, if any, and whether each fetch runs under
        `--refresh`.
    """
    packed(data, *PIECED, Pack.COOPS.packed)

    def answer(
        *,
        at       : str = HEAD,
        attached : Mapping[str, Mapping] = frozendict(),
        changed  : str              = "",
        failing  : str | None       = None,
        refresh  : bool             = False,
        releases : tuple[bool, ...] = (True,),
        reread   : tuple[bool, ...] | None = None
    ):
        """
        Registers the answer to each command the task runs, as the fixture
        sets out.
        """
        fp.register(["git", "status", "--porcelain"], stdout=changed)
        fp.register(["git", "rev-parse", "HEAD"], stdout=f"{at}\n")
        headed(HEAD)
        for drafts, carried in ((releases, {}), (reread or releases, attached)):
            drafted(
                assets = [uploaded(name, **asset) for name, asset in carried.items()],
                drafts     = drafts,
                milestones = [RELEASED]
            )

        for command in [
            *dict.fromkeys(pack.fetch(refresh=refresh) for pack in Pack),
            "mise run data:pack"
        ]:
            fp.register(split(command), returncode=int(command == failing))

        fp.register(
            ["gh", "release", "delete-asset", "0.4.0", fp.any(max=1, min=1), "--yes"],
            occurrences = len(attached)
        )
        fp.register(
            ["gh", "release", "upload", "0.4.0", fp.any()],
            occurrences = len(Pack)
        )

    return answer


@fixture
def attach(load_task: TaskLoader) -> ModuleType:
    """
    Loads the attach task as a module.
    """
    return load_task(".mise/tasks/gha/attach.py")


@mark.parametrize(
    "attached",
    [
        param({}, id="fresh"),
        param(dict.fromkeys(PIECED, {}), id="kept"),
        param(
            {
                "coops.tar.zst"             : {},
                "erddap.tar.zst"            : {"digest": "sha256:0000"},
                "geoid.tar.zst"             : {"digest": None},
                "gnss.tar.zst"              : {"state": "open"},
                "notes.txt"                 : {},
                "swot-unsmoothed.tar.zst.1" : {},
                "swot-unsmoothed.tar.zst.2" : {"digest": "sha256:0000"},
                "swot-unsmoothed.tar.zst.3" : {}
            },
            id = "replacing"
        )
    ]
)
def test_attaching_sends_the_commands_its_snapshot_holds(
    answered : Answerer,
    attach   : ModuleType,
    attached : dict[str, dict],
    capsys   : CaptureFixture[str],
    data     : Store,
    fp       : FakeProcess,
    snapshot : SnapshotAssertion
):
    """
    Asserts that the task reads the checkout, `main`'s head, and the draft,
    runs each fetch a `Pack` names once and then the pack, reads the draft
    again, and for each tar keeps every file the draft carries uploaded with
    the digest of the file of its name the pack holds, deletes every other
    file of it the draft carries, one listing another digest or none, one
    in another state, and a piece past the new count among them, with a file
    of no tar left alone, and then uploads the files the pack holds that the
    draft lacks in the order a seed reads them, the commands followed by the
    line printed for each file kept, each deletion, and each upload.
    """
    answered(attached=attached)

    attach.Attachment.read().apply()

    assert (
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
            for command in dict.fromkeys(pack.fetch() for pack in Pack)
        ),
        param("mise run data:pack", id="pack")
    ]
)
def test_a_fetch_or_the_pack_failing_changes_no_tar(
    answered : Answerer,
    attach   : ModuleType,
    failing  : str,
    fp       : FakeProcess
):
    """
    Asserts that a fetch exiting nonzero stops the task naming it once every
    fetch has run, without packing, and that a pack exiting nonzero stops it
    as well, either way before a file of the draft is deleted or uploaded.
    """
    answered(attached={"coops.tar.zst": {}}, failing=failing)

    with raises(SystemExit, match=f"{failing} failed, so mise run gha:attach changed"):
        attach.Attachment.read().apply()

    assert (
        not any(command[:2] == ["gh", "release"] for command in fp.calls),
        ["mise", "run", "data:pack"] in fp.calls
    ) == (True, failing == "mise run data:pack")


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


def test_attaching_to_a_release_published_while_the_data_are_packed_changes_no_tar(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess
):
    """
    Asserts that a release published between the read before the fetches
    and the read after the pack stops the task before it deletes or uploads
    a file.
    """
    answered(attached={"coops.tar.zst": {}}, reread=(False,))

    with raises(SystemExit, match="0.4.0 was published while the data were packed"):
        attach.Attachment.read().apply()

    assert not any(command[:2] == ["gh", "release"] for command in fp.calls)


def test_attaching_under_refresh_asks_every_source_for_every_file_again(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess
):
    """
    Asserts that the task's `--refresh` runs each fetch a `Pack` names once
    with `--refresh` after it, NGL's among them with the flag only once,
    before the pack.
    """
    answered(refresh=True)

    attach.main(refresh=True)

    assert [" ".join(command) for command in fp.calls if command[:2] == [
        "mise", "run"
    ]] == [
        "mise run data:fetch:coast --refresh", "mise run data:fetch:gauges --refresh",
        "mise run data:fetch:geoid --refresh", "mise run data:fetch:gnss --refresh",
        "mise run data:fetch:swot --yes --refresh",
        "mise run data:fetch:swot l3 --yes --refresh",
        "mise run data:pack"
    ]
