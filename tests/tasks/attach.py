"""
Pins the commands the attach task runs, covering the draft and the commit
`main` heads it reads, the site the `🌊 Pages` workflow built from that
commit, each file of a tar it deletes from the draft because the commit's
`packs.json` pins no such file, and the one upload of every pinned file the
draft lacks under its digest beside the site, and the release, the record,
the cache, or the missing site it stops on, with every command answered by
`pytest-subprocess`, so no test reaches GitHub. The commands a run sends are
compared against a plain snapshot under `fixtures/attach/`, so a change to
what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable, Mapping
from common.hooks      import ROOT
from common.releases   import PIECED, uploaded
from common.tasks      import Drafter, HEAD, Header, Pinner, Siter, TaskLoader, transcribed
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from re               import sub
from subprocess       import DEVNULL, run
from syrupy.assertion import SnapshotAssertion
from types            import ModuleType

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Pack, Release, Tar

pytestmark = mark.reads(".mise")

type Answerer = Callable[..., None]
PINNED        = (*(pack.asset for pack in Pack), Release.notice)
SPANNING      = tuple(
    Tar(cycle=cycle, pack=Pack.SWOT_UNSMOOTHED).asset for cycle in ("012", "013")
)
"""
The tars of two cycles of the Unsmoothed file, the first of which an earlier
release carries in the case pinning it there.
"""
RELEASED = {
    "description" : "",
    "number"      : 4,
    "title"       : "0.4"
}


@fixture
def answered(
    drafted : Drafter,
    fp      : FakeProcess,
    headed  : Header,
    sited   : Siter
) -> Answerer:
    """
    Answers every command the attach task runs through `fp`.

    Returns:
        A function that registers those answers beside whether each release
        carrying `0.4.0` is a draft, the files the draft carries, each
        uploaded with the digest `uploaded` lists for its name or with the
        digest and the state a case gives it, the successful runs of
        `🌊 Pages` on `HEAD`, and the numbers of those whose site expired.
    """

    def answer(
        *,
        attached : Mapping[str, Mapping] = frozendict(),
        built    : tuple[int, ...]       = (40, 41),
        expired  : tuple[int, ...]       = (),
        releases : tuple[bool, ...]      = (True,)
    ):
        """
        Registers the answer to each command the task runs, as the fixture
        sets out.
        """
        drafted(
            assets     = [uploaded(name, **asset) for name, asset in attached.items()],
            drafts     = releases,
            milestones = [RELEASED]
        )
        headed(HEAD)
        sited(built, expired=expired)
        fp.register(["gh", "run", "download", fp.any()], callback=deployed)
        fp.register(
            ["gh", "release", "delete-asset", "0.4.0", fp.any(max=1, min=1), "--yes"],
            occurrences = len(attached)
        )
        fp.register(["gh", "release", "upload", "0.4.0", "--clobber", fp.any()])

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
    "names, earlier, attached",
    [
        param(PINNED, {}, {}, id="fresh"),
        param(PIECED, {}, dict.fromkeys((*PIECED, Release.site), {}), id="kept"),
        param(
            (*PINNED, *SPANNING),
            dict.fromkeys(("coops.tar.zst", SPANNING[0]), "0.3.0"),
            {SPANNING[0]: {}},
            id = "spanning"
        ),
        param(
            PIECED,
            {},
            {
                "NOTICE.md"               : {"digest": "sha256:0000"},
                "coops.tar.zst"           : {},
                "erddap.tar.zst"          : {"digest": "sha256:0000"},
                "geoid.tar.zst"           : {"digest": None},
                "gnss.tar.zst"            : {"state": "open"},
                "notes.txt"               : {},
                "site.tar"                : {},
                "swot-unsmoothed.tar.zst" : {},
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
    earlier  : dict[str, str],
    fp       : FakeProcess,
    names    : tuple[str, ...],
    pinning  : Pinner,
    snapshot : SnapshotAssertion
):
    """
    Asserts that the task reads the draft and `main`'s head, downloads the
    site the newest successful run of `🌊 Pages` there keeps, deletes each
    file of a tar the draft carries that `packs.json` there does not pin, a
    piece past the pinned count and a tar whole where the record pins pieces
    among them, and a tar `packs.json` pins to an earlier release, with a
    file of no tar left alone, then uploads in one call, under `--clobber`,
    each file pinned to no earlier release that the draft lacks under its
    digest, one listing another digest or none and one in another state
    among them, beside the site, the commands followed by the line printed
    for each deletion and the upload.
    """
    pinning(*names, earlier=earlier)
    answered(attached=attached)

    attach.Attachment.read().apply()

    assert sub(
        r"\S*/\.attach-\w+",
        "landing",
        transcribed(fp.calls) + capsys.readouterr().out
    ) == snapshot


@mark.parametrize(
    "pinned, state, refusal",
    [
        param({}, {"releases": (False,)}, "^0.4.0 is published", id="published"),
        param({}, {"releases": ()}, "^No release carries 0.4.0", id="no-release"),
        param(
            {"heads": ()},
            {},
            f"^{HEAD} pins no release files in packs.json, so mise run gha:attach sent "
            "nothing. Run mise run data:pack, then merge the packs.json it writes. "
            "Then run mise run gha:attach again.$",
            id = "no-record"
        ),
        param(
            {},
            {"built": ()},
            f"^no run of 🌊 Pages on {HEAD} kept its site",
            id = "site never built"
        ),
        param(
            {},
            {"expired": (40, 41)},
            f"^no run of 🌊 Pages on {HEAD} kept its site, so mise run gha:attach "
            "changed no file on 0.4.0. Run gh workflow run pages.yml --ref main and "
            "let it pass. Then run mise run gha:attach again.$",
            id = "site expired"
        ),
        param(
            {"kept": PINNED[2:]},
            {"attached": {PINNED[0]: {}}},
            f"^.cache/releases/ lacks {PINNED[1]}, which",
            id = "cache lacking a pinned file"
        )
    ]
)
def test_attaching_stops_before_it_changes_the_draft(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess,
    pinned   : dict,
    pinning  : Pinner,
    refusal  : str,
    state    : dict,
    subtests : Subtests
):
    """
    Asserts that the task stops before a file of the draft is deleted or
    uploaded, naming the cause, where the release of the open milestone is
    published or missing, the commit `main` heads holds no `packs.json`, no
    run of `🌊 Pages` on that commit kept a site it can still download, or
    `.cache/releases/` lacks a pinned file the draft lacks, while a pinned
    file the draft already carries needs no copy there.
    """
    pinning(*PINNED, **pinned)
    answered(**state)

    with raises(SystemExit, match=refusal):
        attach.Attachment.read().apply()


    for command in fp.calls:
        with subtests.test(command=command):
            assert command[:2] != ["gh", "release"]


def test_attaching_a_site_holding_a_source_with_no_terms_sends_nothing(
    attach      : ModuleType,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the task stops ahead of every command where the declaration
    lists a source with no terms under the site, naming the source.
    """
    licensing = Licensing.shipped()
    source    = licensing.sources["usgs1994"].model_copy(
        update = {"name": "Unlisted", "terms": None}
    )
    monkeypatch.setattr(
        Licensing,
        "shipped",
        classmethod(
            lambda cls: licensing.model_copy(
                update = {"sources": {**licensing.sources, "usgs1994": source}}
            )
        )
    )

    with raises(SystemExit, match="^site.tar holds Unlisted"):
        attach.Attachment.read()

    assert not fp.calls


def test_attaching_a_site_the_newest_run_lost_takes_the_one_an_earlier_run_keeps(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess,
    pinning  : Pinner
):
    """
    Asserts that the task downloads the site of an earlier successful run
    of `🌊 Pages` on `main`'s head where the newest one no longer keeps
    its own.
    """
    pinning(*PINNED)
    answered(expired=(41,))

    attach.Attachment.read().apply()

    assert [
        command[3] for command in fp.calls if command[:3] == ["gh", "run", "download"]
    ] == ["40"]


def test_attaching_stops_at_its_confirm_prompt_without_a_terminal():
    """
    Asserts that `mise run gha:attach` asks for confirmation before the task
    runs, so a run with no terminal to answer it exits 1 naming the prompt
    before it reads GitHub.
    """
    ran = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "gha:attach"],
        capture_output = True,
        cwd            = ROOT,
        stdin          = DEVNULL,
        text           = True
    )

    assert (ran.returncode, "requires confirmation" in ran.stderr) == (1, True)

