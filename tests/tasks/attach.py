"""
Pins the commands the attach task runs, covering each fetch a `Pack` names,
run once and before the pack, the example passes' check and each check
`Rebuild` names after the pack, the site the `🌊 Pages` workflow built from
`main`'s head, each file of each tar it keeps on the draft read again after
the pack, every other file of the tar it deletes from the draft before it
uploads the files the pack holds that the draft lacks, and the checkout,
the release, the fetch, the pack, each check, the missing site, or the
publish between its two reads it stops on, with every command answered by
`pytest-subprocess`, so no test reaches GitHub or a source. The commands a
run sends are compared against a plain snapshot under `fixtures/attach/`, so
a change to what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable, Mapping
from common.hooks      import ROOT
from common.releases   import PIECED, packed, uploaded
from common.tasks      import Drafter, HEAD, Header, TaskLoader, transcribed
from datetime          import UTC, datetime
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from re               import sub
from shlex            import split
from subprocess       import DEVNULL, run
from syrupy.assertion import SnapshotAssertion
from types            import ModuleType

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Pack, Rebuild
from tidemark.sources.storage.store    import Store

type Answerer = Callable[..., None]
CHECKS = ("mise run data:excerpt -- --check", *(record.check for record in Rebuild))
STEPS  = [*Pack.fetches(), "mise run data:pack", *CHECKS]
TODAY  = (
    datetime.now(UTC)
            .date()
            .isoformat()
)
FINISHED = {"a": {"at": "2026-11-01T00:00:00Z"}}
RELEASED = {
    "description" : "",
    "due_on"      : None,
    "number"      : 4,
    "title"       : "0.4"
}


@fixture
def answered(
    data        : Store,
    drafted     : Drafter,
    fp          : FakeProcess,
    headed      : Header,
    monkeypatch : MonkeyPatch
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
        and the state a case gives it, as `uploaded` writes them, the fetch,
        the pack, or the check that fails, if any, whether each fetch runs
        under `--refresh`, and the runs of `🌊 Pages` on `HEAD` and whether
        downloading the newest one's site succeeds.
    """
    packed(data, *PIECED, Pack.COOPS.packed)

    def answer(
        *,
        at       : str = HEAD,
        attached : Mapping[str, Mapping] = frozendict(),
        built    : str              = "41\n40\n",
        changed  : str              = "",
        expired  : bool             = False,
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
            *Pack.fetches(refresh=refresh),
            "mise run data:pack",
            *CHECKS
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
            occurrences = len(Pack) + 2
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
        param({}, id="fresh"),
        param(dict.fromkeys(PIECED, {}), id="kept"),
        param(
            {
                "NOTICE.md"      : {"digest": "sha256:0000"},
                "coops.tar.zst"  : {},
                "erddap.tar.zst" : {"digest": "sha256:0000"},
                "geoid.tar.zst"  : {"digest": None},
                "gnss.tar.zst"   : {"state": "open"},
                "notes.txt"      : {},
                "site.tar"       : {},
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
    runs each fetch a `Pack` names once, then the pack, then the schedule's
    check, reads the draft again, downloads the site the newest successful
    run of `🌊 Pages` on `main`'s head built and replaces the draft's
    `site.tar` with it, and for each tar keeps every file the draft carries
    uploaded with the digest of the file of its name the pack holds, deletes
    every other file of it the draft carries, one listing another digest or
    none, one in another state, and a piece past the new count among them,
    with a file of no tar left alone, and then uploads the files the pack
    holds that the draft lacks in the order a seed reads them, the commands
    followed by the line printed for each file kept, each deletion, and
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
            for command in Pack.fetches()
        ),
        param("mise run data:pack", id="pack"),
        *(param(check, id=check.split()[2]) for check in CHECKS)
    ]
)
def test_a_fetch_the_pack_or_a_check_failing_changes_no_file(
    answered : Answerer,
    attach   : ModuleType,
    failing  : str,
    fp       : FakeProcess
):
    """
    Asserts that a fetch exiting nonzero stops the task naming it once every
    fetch has run, without packing, that a pack exiting nonzero stops it
    without a check, and that a check exiting nonzero stops it without the
    check after it, each before a file of the draft is deleted or uploaded,
    and that a failing check of a record `Rebuild` names points the refusal
    at `tidemark update`.
    """
    answered(attached={"coops.tar.zst": {}}, failing=failing)

    with raises(
        SystemExit,
        match = f"^{failing} failed, so mise run gha:attach changed"
    ) as refusal:
        attach.Attachment.read().apply()

    assert (
        not any(command[:2] == ["gh", "release"] for command in fp.calls),
        ["mise", "run", "data:pack"] in fp.calls,
        *(split(check) in fp.calls for check in CHECKS),
        "Run tidemark update" in str(refusal.value)
    ) == (
        True,
        failing in {"mise run data:pack", *CHECKS},
        *(failing in CHECKS[ran:] for ran in range(len(CHECKS))),
        failing in CHECKS[1:]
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
    answered(attached={"coops.tar.zst": {}}, **site)

    with raises(SystemExit, match=f"^No run of 🌊 Pages on {HEAD} kept its site"):
        attach.Attachment.read().apply()

    assert not any(command[:2] == ["gh", "release"] for command in fp.calls)


def test_attaching_a_site_holding_a_source_with_no_terms_sends_nothing(
    attach      : ModuleType,
    data        : Store,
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
    before the pack and the schedule's check.
    """
    answered(refresh=True)

    attach.main(refresh=True)

    assert [" ".join(command) for command in fp.calls if command[:2] == [
        "mise", "run"
    ]] == [
        "mise run data:catalog -- --check", "mise run data:fetch:coast --refresh",
        "mise run data:fetch:gauges --refresh", "mise run data:fetch:geoid --refresh",
        "mise run data:fetch:gnss --refresh",
        "mise run data:fetch:swot --yes --refresh",
        "mise run data:fetch:swot l3 --yes --refresh",
        "mise run data:pack",
        *CHECKS
    ]


@mark.parametrize(
    "failing, kept",
    [
        param(
            Pack.fetches()[1],
            [command for command in Pack.fetches() if command != Pack.fetches()[1]],
            id = "fetch"
        ),
        param("mise run data:pack", Pack.fetches(), id="pack"),
        *(
            param(
                check,
                [*Pack.fetches(), "mise run data:pack", *CHECKS[:at]],
                id = check.split()[2]
            )
            for at, check in enumerate(CHECKS)
        )
    ]
)
def test_a_rerun_after_a_failure_starts_at_the_step_that_failed(
    answered : Answerer,
    attach   : ModuleType,
    capsys   : CaptureFixture[str],
    failing  : str,
    fp       : FakeProcess,
    kept     : list[str]
):
    """
    Asserts that a run after one that failed at a step, from the same
    commit, keeps each step the first finished whose inputs are unchanged
    and runs the rest, so a fetch failing reruns that fetch, the pack, and
    every check while the other fetches are kept, and a failing pack or
    check reruns from itself on.
    """
    steps = [*Pack.fetches(), "mise run data:pack", *CHECKS]
    answered(failing=failing)

    with raises(SystemExit):
        attach.Attachment.read().apply()

    answered()
    capsys.readouterr()
    before = len(fp.calls)
    attach.Attachment.read().apply()
    out = capsys.readouterr().out

    assert (
        [step for step in steps if split(step) in list(fp.calls)[before:]],
        [step for step in steps if f"kept {step}, which finished from {HEAD}" in out]
    ) == ([step for step in steps if step not in kept], kept)


@mark.parametrize(
    "recorded, read",
    [
        param(
            {"commit": HEAD, "day": TODAY, "finished": FINISHED},
            {"a"},
            id = "same-commit"
        ),
        param(
            {"commit": "0b1d2e3f", "day": TODAY, "finished": FINISHED},
            set(),
            id = "another-commit"
        ),
        param(
            {"commit": HEAD, "day": "2026-11-01", "finished": FINISHED},
            set(),
            id = "earlier-day"
        ),
        param({"commit": HEAD, "finished": "torn"}, set(), id="another-shape")
    ]
)
@mark.usefixtures("data")
def test_a_kept_step_counts_only_from_the_same_commit_on_the_same_day(
    attach   : ModuleType,
    read     : set[str],
    recorded : dict
):
    """
    Asserts that the steps kept from an earlier run count only where it ran
    from the same commit on the same UTC day, and that a record of another
    shape counts as none.
    """
    path = Store.cache("roll") / "steps.json"
    path.parent.mkdir(parents=True)
    path.write_text(dumps(recorded), encoding="utf-8")

    assert set(attach.Kept.read(HEAD).finished) == read


@mark.parametrize(
    "reads, current",
    [
        param([], True, id="reading-nothing"),
        param(["fetch"], True, id="its-input-unchanged"),
        param(["fetch", "other"], False, id="an-input-never-finished")
    ]
)
def test_a_step_is_current_only_while_each_step_it_read_is_unchanged(
    attach  : ModuleType,
    current : bool,
    reads   : list[str]
):
    """
    Asserts that a step finished from the commit counts as current only
    while every step it read is still recorded as finishing when it had, and
    that a step that finished again since leaves it stale.
    """
    then  = datetime(2026, 11, 1, tzinfo=UTC)
    later = datetime(2026, 11, 2, tzinfo=UTC)
    kept  = attach.Kept(
        commit   = HEAD,
        finished = {
            "fetch" : attach.Finished(at=then),
            "pack"  : attach.Finished(at=later, read={read: then for read in reads})
        }
    )
    rerun = kept.model_copy(
        update = {"finished": kept.finished | {"fetch": attach.Finished(at=later)}}
    )

    assert (kept.current("pack", reads), rerun.current("pack", reads)) == (
        current,
        not reads and current
    )


@mark.parametrize(
    "seeded, refresh, rerun",
    [
        param({}, False, [], id="all-current"),
        param(
            {"fetched": "2026-11-02T00:00:00Z"},
            False,
            ["mise run data:pack", *CHECKS],
            id = "a-fetch-newer-than-the-pack-read"
        ),
        param({"day": "2026-11-01"}, False, STEPS, id="an-earlier-day"),
        param(
            {},
            True,
            [*Pack.fetches(refresh=True), "mise run data:pack", *CHECKS],
            id = "refresh"
        )
    ]
)
def test_a_rerun_keeps_only_the_steps_whose_record_still_holds(
    answered : Answerer,
    attach   : ModuleType,
    fp       : FakeProcess,
    refresh  : bool,
    rerun    : list[str],
    seeded   : dict
):
    """
    Asserts that a run over a record holding every step finished keeps each
    step, that a fetch finished later than the pack recorded reading it
    runs the pack and every check again but no fetch, that a record from an
    earlier UTC day runs every step, and that `--refresh` runs every step
    whatever the record holds.
    """
    then = "2026-11-01T00:00:00Z"
    path = Store.cache("roll") / "steps.json"
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(
        dumps(
            {
                "commit"   : HEAD,
                "day"      : seeded.get("day", TODAY),
                "finished" : {
                    command: {
                        "at"   : seeded.get("fetched", then)
                        if command == Pack.fetches()[1]
                        else then,
                        "read" : dict.fromkeys(
                            Pack.fetches()
                            if command == "mise run data:pack"
                            else ["mise run data:pack"] if command in CHECKS else [],
                            then
                        )
                    }
                    for command in STEPS
                }
            }
        ),
        encoding = "utf-8"
    )
    answered(refresh=refresh)

    attach.Attachment.read(refresh=refresh).apply()

    assert [
        " ".join(command) for command in fp.calls if command[:2] == ["mise", "run"]
    ] == rerun
