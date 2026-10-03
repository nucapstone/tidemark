"""
Pins which of the create, refresh, and deny paths the draft cut takes from
the releases the repository carries, loading the cut task over a scratch
manifest with every `gh` command it runs answered by `pytest-subprocess`.
Each path's commands are compared against a plain snapshot under
`fixtures/cut/`, so a change to what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from shlex             import join
from subprocess        import CalledProcessError
from syrupy.assertion  import SnapshotAssertion
from types             import ModuleType

type Loader = Callable[[list[dict]], object]


@fixture
def cut(
    fp          : FakeProcess,
    load_task   : Callable[[str], ModuleType],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> Loader:
    """
    Writes a scratch manifest carrying version `0.2.0` and enters its
    directory, with every `gh` command the task runs answered by `fp`.
    The release listing answers with the releases the loader is given, the
    notes request answers with a freshly generated list, and a release write
    answers with the release's URL.

    Returns:
        A loader that imports the cut task against those answers and builds
        the draft of the manifest's version.
    """
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nversion = "0.2.0"\n',
        encoding = "utf-8"
    )
    monkeypatch.chdir(tmp_path)

    def load(releases: list[dict]) -> object:
        """
        Registers the stdout each `gh` command returns, then imports the
        task from the worktree root and builds the draft.
        """
        defaults = {"body": "", "url": "https://example.invalid/r"}
        fp.register(
            ["gh", "api", "repos/{owner}/{repo}/releases", "--method", "GET", fp.any()],
            stdout = "".join(f"{dumps(defaults | release)}\n" for release in releases)
        )
        fp.register(
            ["gh", "api", "repos/{owner}/{repo}/releases/generate-notes", fp.any()],
            stdout = (
                "<!-- Release notes generated using configuration in "
                ".github/release.yml at main -->\n\n## Pull Requests\n* fresh\n"
            )
        )
        fp.register(["gh", "release", fp.any()], stdout="https://example.invalid/r\n")
        return load_task(".mise/tasks/gha/cut.py").Draft.declared()

    return load


@mark.parametrize(
    "releases, state, code",
    [
        ([], "created", 0),
        ([{"draft": True}], "refreshed", 0),
        ([{"draft": False}], "denied", 1),
        ([{"draft": True}, {"draft": False}], "denied", 1)
    ],
    ids = ["created", "refreshed", "denied", "denied-beside-a-draft"]
)
def test_the_path_follows_the_release_carrying_the_version(
    capsys   : CaptureFixture[str],
    code     : int,
    cut      : Loader,
    releases : list[dict],
    state    : str
):
    """
    Asserts that the task creates a draft when no release carries the
    version, refreshes the draft that carries it, and denies a version a
    published release carries with a nonzero status, whether or not a draft
    for that version sits beside it.
    """
    assert cut(releases).maintain() == code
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
    cut      : Loader,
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
    cut    : Loader
):
    """
    Asserts that a denial emits the published release's URL rather than the
    URL of a draft the listing returns ahead of it.
    """
    cut(
        [
            {"draft": True, "url": "https://example.invalid/draft"},
            {"draft": False, "url": "https://example.invalid/published"}
        ]
    ).maintain()

    assert "url=https://example.invalid/published" in capsys.readouterr().out


def test_a_denial_names_the_version_bump_as_the_fix(
    capsys : CaptureFixture[str],
    cut    : Loader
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


def test_a_failed_listing_read_stops_the_run(cut: Loader, fp: FakeProcess):
    """
    Asserts that a failed read of the release listing raises rather than
    falling through to the create path, because a failed read cannot show
    whether a release already carries the version. The failing answer is
    registered before the loader's, so it is the first one the task reads.
    """
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/releases", "--method", "GET", fp.any()],
        returncode = 1
    )

    with raises(CalledProcessError):
        cut([]).maintain()


def test_the_outputs_land_in_the_file_the_runner_names(
    cut         : Loader,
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


@mark.parametrize(
    "draft, published",
    [(True, False), (False, True)],
    ids = ["a draft", "a published release"]
)
def test_a_listed_release_reads_its_line_of_the_listing(
    draft     : bool,
    load_task : Callable[[str], ModuleType],
    published : bool
):
    """
    Asserts that a line of the release listing reads as the release's notes,
    its address, and whether it is published rather than a draft.
    """
    release = load_task(".mise/tasks/gha/cut.py").ListedRelease.read(
        dumps({"body": "notes", "draft": draft, "url": "https://example.invalid/r"})
    )

    assert (release.body, release.published, release.url) == (
        "notes", published, "https://example.invalid/r"
    )
