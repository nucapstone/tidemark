"""
Pins the commands the attach task runs, covering the draft and the commit
`main` heads it reads, the site the `🌊 Pages` workflow built from that
commit, each file of a tar it deletes from the draft because the commit's
`packs.json` pins no such file, the uploads of every pinned file the
draft lacks under its digest beside the site, split across processes by
size and sent again where one fails, and the release, the record, the
cache, or the missing site it stops on, with every command answered by
`pytest-subprocess`, so no test reaches GitHub. The commands a run sends are
compared against a plain snapshot under `fixtures/attach/`, so a change to
what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable, Mapping, Sequence
from common.hooks      import ROOT
from common.releases   import PIECED, uploaded
from common.tasks      import Drafter, HEAD, Header, Pinner, Siter, TaskLoader, transcribed
from hashlib           import sha256
from io                import StringIO
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from re               import sub
from subprocess       import CalledProcessError, DEVNULL, run
from syrupy.assertion import SnapshotAssertion
from task_io          import GhCall
from tenacity         import wait
from threading        import Barrier
from types            import ModuleType

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Milestone, Pack, Packs, Pin, Release, Tar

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
BUILT = b"site" * 8
"""
The site `deployed` downloads, larger than any file a case pins.
"""
RELEASED = {
    "description" : "",
    "number"      : 4,
    "title"       : "0.4"
}
SITE = f"sha256:{sha256(BUILT).hexdigest()}"
"""
The digest GitHub lists for the site `deployed` downloads.
"""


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
        `🌊 Pages` on `HEAD`, the numbers of those whose site expired, and
        the status each upload exits with in the order they start.
    """

    def answer(
        *,
        attached : Mapping[str, Mapping] = frozendict(),
        built    : tuple[int, ...]       = (40, 41),
        expired  : tuple[int, ...]       = (),
        releases : tuple[bool, ...]      = (True,),
        uploads  : Sequence[int]         = (0,) * 4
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
        for returncode in uploads:
            fp.register(
                ["gh", "release", "upload", "0.4.0", "--clobber", fp.any()],
                returncode = returncode,
                stderr     = "HTTP 408\n" if returncode else ""
            )

    return answer


@fixture
def retried(attach: ModuleType, monkeypatch: MonkeyPatch) -> list[float]:
    """
    Records each wait before an upload is sent again in place of sleeping.

    Returns:
        The waits in the order they were drawn, in seconds.
    """
    waits: list[float] = []
    monkeypatch.setattr(attach.Upload.patience, "sleep", waits.append)

    return waits


def deployed(run: FakePopen):
    """
    Writes the `artifact.tar` the `github-pages` artifact holds into the
    directory `gh run download` names in its `--dir`.
    """
    Path(run.args[run.args.index("--dir") + 1], "artifact.tar").write_bytes(BUILT)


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
    file of no tar left alone, then uploads, under `--clobber` and across up
    to four commands, each file pinned to no earlier release that the draft
    lacks under its digest, one listing another digest or none and one in
    another state among them, beside the site, the uploads in order of the
    files each names, since they start together, and the commands followed
    by the line printed for each deletion and the upload.
    """
    pinning(*names, earlier=earlier)
    answered(attached=attached)

    attach.Attachment.read().apply()

    assert sub(
        r"\S*/\.attach-\w+",
        "landing",
        transcribed(
            sorted(fp.calls, key=lambda call: call[5:] if "upload" in call else [])
        ) + capsys.readouterr().out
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


def test_an_upload_that_keeps_failing_stops_after_its_last_attempt(
    answered    : Answerer,
    attach      : ModuleType,
    drafted     : Drafter,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    pinning     : Pinner,
    retried     : list[float]
):
    """
    Asserts that a file whose upload fails on every attempt raises after the
    tenth, each wait drawn from a window that doubles up to 2 minutes, here
    half of it.
    """
    monkeypatch.setattr(wait.random, "uniform", lambda low, high: high / 2)
    pinning(*PINNED[:1])
    answered(uploads=[1] * 20)
    for _ in range(9):
        drafted(drafts=(True,), milestones=[RELEASED])

    with raises(CalledProcessError):
        attach.Attachment.read().apply()

    assert (
        fp.call_count(["gh", "release", "upload", fp.any()]),
        retried
    ) == (20, [0.5, 1, 2, 4, 8, 16, 32, 60, 60])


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


@mark.parametrize(
    "held",
    [
        param((), id="nothing held"),
        param(("coops.tar.zst", "site.tar"), id="some held"),
        param((*PINNED, "site.tar"), id="everything held")
    ]
)
def test_a_failed_upload_sends_again_only_what_the_draft_lacks(
    answered    : Answerer,
    attach      : ModuleType,
    drafted     : Drafter,
    fp          : FakeProcess,
    held        : tuple[str, ...],
    monkeypatch : MonkeyPatch,
    pinning     : Pinner,
    retried     : list[float]
):
    """
    Asserts that where the upload commands fail, the task prints what each
    wrote on standard error, waits, reads the draft again, and uploads only
    the files the draft lacks whole under their digest, the site among them
    under the digest of the one downloaded.
    """
    pinning(*PINNED)
    answered(uploads=[1, 0, 0, 1])
    drafted(
        assets = [
            uploaded(name, **{"digest": SITE} if name == Release.site else {})
            for name in held
        ],
        drafts     = (True,),
        milestones = [RELEASED]
    )
    fp.register(
        ["gh", "release", "upload", "0.4.0", "--clobber", fp.any()],
        occurrences = 4
    )

    printed = StringIO()
    monkeypatch.setattr(attach, "stderr", printed)

    attach.Attachment.read().apply()

    sent = [
        {Path(file).name for file in call[5:]} for call in fp.calls if "upload" in call
    ]
    assert (
        set().union(*sent[:4]),
        set().union(*sent[4:]),
        len(retried),
        printed.getvalue()
    ) == (
        {*PINNED, Release.site},
        {*PINNED, Release.site} - {*held},
        1,
        "HTTP 408\n" * 2
    )


@mark.parametrize("failed", range(4))
def test_a_lone_failed_upload_is_sent_again(
    answered : Answerer,
    attach   : ModuleType,
    drafted  : Drafter,
    failed   : int,
    fp       : FakeProcess,
    pinning  : Pinner,
    retried  : list[float]
):
    """
    Asserts that one upload command failing, whichever of the four it is,
    reads the draft again and sends what it lacks.
    """
    pinning(*PINNED)
    answered(uploads=[int(started == failed) for started in range(4)])
    drafted(drafts=(True,), milestones=[RELEASED])
    fp.register(
        ["gh", "release", "upload", "0.4.0", "--clobber", fp.any()],
        occurrences = 4
    )

    attach.Attachment.read().apply()

    assert (
        fp.call_count(["gh", "release", "upload", fp.any()]),
        len(retried)
    ) == (8, 1)


@mark.parametrize(
    "draft, refusal, titles",
    [
        param((False,), "0.4.0 is no longer the draft", ("0.4",), id="published"),
        param((), "No release carries 0.4.0, so .* stopped", ("0.4",), id="deleted"),
        param((), "No milestone is open, so .* stopped", (), id="milestone closed"),
        param((True,), "0.4.0 is no longer the draft", ("0.3",), id="another draft")
    ]
)
def test_a_retry_stops_where_the_draft_is_gone(
    answered : Answerer,
    attach   : ModuleType,
    draft    : tuple[bool, ...],
    drafted  : Drafter,
    fp       : FakeProcess,
    pinning  : Pinner,
    refusal  : str,
    retried  : list[float],
    titles   : tuple[str, ...]
):
    """
    Asserts that a retry uploads nothing where the release was published or
    deleted, its milestone was closed, or another release became the draft,
    after the first attempt.
    """
    pinning(*PINNED)
    answered(uploads=[1] * 4)
    drafted(
        drafts     = draft,
        milestones = [RELEASED | {"title": title} for title in titles],
        tag        = f"{next(iter(titles), '0.4')}.0"
    )

    with raises(SystemExit, match=f"^{refusal}"):
        attach.Attachment.read().apply()

    assert fp.call_count(["gh", "release", "upload", fp.any()]) == 4


@mark.parametrize(
    "read",
    [
        param(["gh", *Milestone.listing()], id="the milestones"),
        param(GhCall.listing("releases").argv, id="the releases")
    ]
)
def test_a_retry_that_cannot_read_the_draft_tries_again(
    answered : Answerer,
    attach   : ModuleType,
    drafted  : Drafter,
    fp       : FakeProcess,
    pinning  : Pinner,
    read     : list[str],
    retried  : list[float]
):
    """
    Asserts that a retry whose read of the milestones or the releases fails
    waits and reads the draft again before it uploads anything.
    """
    pinning(*PINNED)
    answered(uploads=[1] * 4)
    fp.register(read, returncode=1)
    for _ in range(2):
        drafted(drafts=(True,), milestones=[RELEASED])
    fp.register(
        ["gh", "release", "upload", "0.4.0", "--clobber", fp.any()],
        occurrences = 4
    )

    attach.Attachment.read().apply()

    assert (
        fp.call_count(["gh", "release", "upload", fp.any()]),
        len(retried)
    ) == (8, 2)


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


@mark.parametrize(
    "sizes, shares",
    [
        param({"a": 9}, [["a"]], id="one file"),
        param(
            {
                "a" : 1,
                "b" : 1,
                "c" : 1,
                "d" : 1,
                "e" : 1
            },
            [["a", "e"], ["b"], ["c"], ["d"]],
            id = "more files than processes"
        ),
        param(
            {
                "a" : 1,
                "b" : 2,
                "c" : 3,
                "d" : 4,
                "e" : 5,
                "f" : 6,
                "g" : 7,
                "h" : 8
            },
            [["h", "a"], ["g", "b"], ["f", "c"], ["e", "d"]],
            id = "a quarter of the bytes each"
        ),
        param(
            {
                "a" : 90,
                "b" : 10,
                "c" : 10,
                "d" : 10,
                "e" : 10,
                "f" : 10,
                "g" : 10
            },
            [["a"], ["b", "e"], ["c", "f"], ["d", "g"]],
            id = "one file past a quarter"
        )
    ]
)
def test_an_upload_splits_its_files_by_size(
    attach   : ModuleType,
    shares   : list[list[str]],
    sizes    : dict[str, int],
    tmp_path : Path
):
    """
    Asserts that the files split across four shares by size, the largest
    first and each into the share of the fewest bytes, leaving out a share
    no file lands in.
    """
    upload = attach.Upload(
        landing = tmp_path,
        packs   = Packs(
            assets = frozendict(
                {
                    name: Pin(digest="sha256:0000", size=size)
                    for name, size in sizes.items()
                }
            ),
            parts = "0" * 64
        ),
        version = "0.4.0"
    )

    assert upload.shares(sizes) == shares


def test_attaching_runs_its_four_uploads_at_once(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess,
    pinning  : Pinner
):
    """
    Asserts that four upload commands run at the same time, each ending only
    once all four have started.
    """
    pinning(*PINNED)
    answered(uploads=[])
    # `timeout` fails the case where fewer than four start, in seconds.
    started = Barrier(4, timeout=30)
    uploads = fp.register(
        ["gh", "release", "upload", "0.4.0", "--clobber", fp.any()],
        callback    = lambda _: started.wait(),
        occurrences = 4
    )

    attach.Attachment.read().apply()

    assert uploads.call_count() == 4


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

