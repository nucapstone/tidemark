"""
Pins which of the create, refresh, and deny paths the draft cut takes from
the releases the repository carries, loading the cut task over a scratch
manifest with every `gh` command it runs answered by `pytest-subprocess`.
Each path's commands are compared against a plain snapshot under
`fixtures/cut/`, so a change to what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable
from common.tasks      import Lister, TaskLoader
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from shlex             import join
from subprocess        import CalledProcessError
from syrupy.assertion  import SnapshotAssertion
from task_io           import Cut
from typing            import Any

type DraftLoader = Callable[..., Any]

GENERATED = (
    "<!-- Release notes generated using configuration in .github/release.yml at "
    "main -->\n\n## Pull Requests\n* fresh"
)


@fixture
def cut(
    fp          : FakeProcess,
    listed      : Lister,
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> DraftLoader:
    """
    Writes a scratch manifest carrying version `0.2.0` and enters its
    directory, with every `gh` command the task runs answered by `fp`. The
    release listing answers with one page holding the releases the loader
    is given, each carrying `0.2.0` unless it names another tag, and exits
    with the status it is given, the notes request answers with a freshly
    generated list, and a release write answers with the release's URL.

    Returns:
        A loader that imports the cut task against those answers and builds
        the draft of the manifest's version.
    """
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nversion = "0.2.0"\n',
        encoding = "utf-8"
    )
    monkeypatch.chdir(tmp_path)

    def load(releases: list[dict], returncode: int = 0) -> Any:
        """
        Registers the stdout each `gh` command returns, then imports the
        task from the worktree root and builds the draft.
        """
        defaults = {
            "body"     : "",
            "html_url" : "https://example.invalid/r",
            "tag_name" : "0.2.0"
        }
        listed(
            "releases",
            [defaults | release for release in releases],
            returncode = returncode
        )
        fp.register(
            ["gh", "api", "repos/{owner}/{repo}/releases/generate-notes", fp.any()],
            stdout = dumps(
                {"body": GENERATED, "name": "0.2.0"}
            )
        )
        fp.register(["gh", "release", fp.any()], stdout="https://example.invalid/r\n")
        return load_task(".mise/tasks/gha/cut.py").Draft.declared()

    return load


@mark.parametrize(
    "releases, state",
    [
        param([], Cut.CREATED, id="created"),
        param(
            [{"draft": False, "tag_name": "0.1.0"}],
            Cut.CREATED,
            id = "created-beside-another-version"
        ),
        param([{"draft": True}], Cut.REFRESHED, id="refreshed"),
        param([{"draft": False}], Cut.DENIED, id="denied"),
        param(
            [{"draft": True}, {"draft": False}],
            Cut.DENIED,
            id = "denied-beside-a-draft"
        )
    ]
)
def test_the_path_follows_the_release_carrying_the_version(
    capsys   : CaptureFixture[str],
    cut      : DraftLoader,
    releases : list[dict],
    state    : Cut
):
    """
    Asserts that the task creates a draft when no release carries the
    version, even beside a published release of another version, refreshes
    the draft that carries it, and denies a version a published release
    carries with the nonzero status `Cut` gives a denial, whether or not a
    draft for that version sits beside it.
    """
    assert cut(releases).maintain() == state.status
    assert f"state={state}" in capsys.readouterr().out


@mark.parametrize(
    "releases",
    [
        param([], id="created"),
        param(
            [
                {
                    "body": (
                        "Two sentences of context.\n\n<!-- Release notes generated "
                        "using configuration in x -->\n\n## Pull Requests\n* stale\n"
                    ),
                    "draft": True
                }
            ],
            id = "refreshed"
        ),
        param([{"draft": False}], id="denied"),
        param([{"draft": True}, {"draft": False}], id="denied-beside-a-draft")
    ]
)
def test_each_path_runs_the_gh_commands_its_snapshot_holds(
    cut      : DraftLoader,
    fp       : FakeProcess,
    releases : list[dict],
    snapshot : SnapshotAssertion
):
    """
    Asserts that each path runs exactly the `gh` commands its snapshot
    holds, one per line. The snapshots pin the paginated listing read, the
    notes GitHub generates and the `--target main` on a created draft, the
    context a refreshed draft keeps above its freshly generated notes, and
    the absence of any write when a published release carries the version.
    """
    cut(releases).maintain()

    assert "".join(f"{join(command)}\n" for command in fp.calls) == snapshot


def test_a_denial_emits_the_published_release_s_url(
    capsys : CaptureFixture[str],
    cut    : DraftLoader
):
    """
    Asserts that a denial emits the published release's URL rather than the
    URL of a draft the listing returns ahead of it.
    """
    cut(
        [
            {"draft": True, "html_url": "https://example.invalid/draft"},
            {"draft": False, "html_url": "https://example.invalid/published"}
        ]
    ).maintain()

    assert "url=https://example.invalid/published" in capsys.readouterr().out


def test_a_denial_names_the_version_bump_as_the_fix(
    capsys : CaptureFixture[str],
    cut    : DraftLoader
):
    """
    Asserts that a published release for the version prints an error
    annotation naming `mise bump` as the fix.
    """
    cut([{"draft": False}]).maintain()
    annotation = capsys.readouterr().err

    assert "::error::0.2.0 is already published" in annotation
    assert "[project].version" in annotation
    assert "mise bump" in annotation


def test_a_draft_carrying_no_notes_takes_the_generated_notes_alone(
    cut : DraftLoader,
    fp  : FakeProcess
):
    """
    Asserts that a draft whose notes GitHub reports as a null body is
    refreshed onto the freshly generated notes with nothing above them.
    """
    cut([{"body": None, "draft": True}]).maintain()

    assert fp.calls[-1] == [
        "gh", "release", "edit", "0.2.0", "--notes", GENERATED, "--target", "main"
    ]


def test_a_failed_listing_read_stops_the_run(cut: DraftLoader):
    """
    Asserts that a failed read of the release listing raises rather than
    falling through to the create path, because a failed read cannot show
    whether a release already carries the version.
    """
    with raises(CalledProcessError):
        cut([], returncode=1).maintain()


def test_the_listing_reads_every_page_through_the_fields_a_release_declares(
    listed    : Lister,
    load_task : TaskLoader
):
    """
    Asserts that the release listing reads the releases on every page it
    returns, each as its tag, the context above its generated notes, its
    address, and whether it is published rather than a draft, leaving out
    every other field GitHub gives a release.
    """
    listed(
        "releases",
        [
            {
                "body"     : None,
                "draft"    : True,
                "html_url" : "https://example.invalid/0.2.0",
                "id"       : 2,
                "tag_name" : "0.2.0"
            }
        ],
        [
            {
                "body"     : f"Context.\n\n{GENERATED}",
                "draft"    : False,
                "html_url" : "https://example.invalid/0.1.0",
                "id"       : 1,
                "tag_name" : "0.1.0"
            }
        ]
    )

    assert [
        (release.tag_name, release.context, release.published, release.html_url)
        for release in load_task(".mise/tasks/gha/cut.py").ListedRelease.listed()
    ] == [
        ("0.2.0", "", False, "https://example.invalid/0.2.0"),
        ("0.1.0", "Context.\n\n", True, "https://example.invalid/0.1.0")
    ]


def test_the_outputs_land_in_the_file_the_runner_names(
    cut         : DraftLoader,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the version, the state `gha:cut` ends in, and the release's
    URL are written as `key=value` lines to the file `$GITHUB_OUTPUT` names,
    which the draft workflow's summary reads.
    """
    output = tmp_path / "output"
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))

    cut([]).maintain()

    assert output.read_text(encoding="utf-8") == (
        "version=0.2.0\nstate=created\nurl=https://example.invalid/r\n"
    )
