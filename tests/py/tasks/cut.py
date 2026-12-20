"""
Pins which of the create, refresh, and deny paths the draft cut takes from
the releases the repository carries, loading the cut task over a scratch
manifest with every `gh` command it runs answered by `pytest-subprocess`.
Each path's commands are compared against a plain snapshot under
`fixtures/cut/`, so a change to what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable
from common.tasks      import Lister, ManifestWriter, TaskLoader, transcribed
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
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
    fp        : FakeProcess,
    listed    : Lister,
    load_task : TaskLoader,
    manifest  : ManifestWriter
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
    manifest('[project]\nversion = "0.2.0"\n')

    def load(releases: list[dict], returncode: int = 0) -> Any:
        """
        Registers the stdout each `gh` command returns, then imports the
        task from the worktree root and builds the draft.
        """
        defaults = {
            "html_url" : "https://example.invalid/r",
            "tag_name" : "0.2.0",
            "assets"   : []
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
        param([{"draft": True}], id="refreshed"),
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
    freshly generated notes a refreshed draft takes as its whole body, and
    the absence of any write when a published release carries the version.
    """
    cut(releases).maintain()

    assert transcribed(fp.calls) == snapshot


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


def test_a_dev0_manifest_maintains_the_final_release_draft(
    capsys    : CaptureFixture[str],
    fp        : FakeProcess,
    listed    : Lister,
    load_task : TaskLoader,
    manifest  : ManifestWriter
):
    """
    Asserts that `Draft.declared()` strips any PEP 440 `.devN` suffix from
    `[project].version` so `2.0.0.dev0` maintains the `2.0.0` draft.
    """
    manifest('[project]\nversion = "2.0.0.dev0"\n')
    listed("releases", [])
    fp.register(["gh", "release", fp.any()], stdout="https://example.invalid/2.0.0\n")

    draft = load_task(".mise/tasks/gha/cut.py").Draft.declared()

    assert draft.version == "2.0.0"
    assert draft.maintain() == Cut.CREATED.status
    assert "version=2.0.0" in capsys.readouterr().out


def test_a_failed_listing_read_stops_the_run(cut: DraftLoader):
    """
    Asserts that a failed read of the release listing raises rather than
    falling through to the create path, because a failed read cannot show
    whether a release already carries the version.
    """
    with raises(CalledProcessError):
        cut([], returncode=1).maintain()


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
