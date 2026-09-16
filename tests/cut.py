"""
Pins which of the create, refresh, and deny paths the draft cut takes from
the releases the repository carries, loading the cut task over a scratch
manifest and recording every `gh` command in place of running it.
"""

from collections.abc import Callable
from json            import dumps
from pathlib         import Path
from pytest          import CaptureFixture, MonkeyPatch, fixture, mark, raises
from subprocess      import CalledProcessError
from types           import ModuleType

Loader = Callable[[list[dict]], tuple[ModuleType, list[tuple[str, ...]]]]


def release_call(commands: list[tuple[str, ...]], verb: str) -> tuple[str, ...]:
    """
    Returns the first `gh release <verb>` command the task ran.
    """
    return next(
        command for command in commands if command[:3] == ("gh", "release", verb)
    )


@fixture
def cut(
    load_task   : Callable[[str], ModuleType],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> Loader:
    """
    Returns a loader that imports the cut task over a manifest carrying
    version `0.2.0` and answers its release listing with the releases it is
    given. The loader returns the module beside the list every `gh` command
    the task runs is recorded into.
    """
    notes = (
        "<!-- Release notes generated using configuration in "
        ".github/release.yml at main -->\n\n## What's Changed\n* fresh\n"
    )

    def load(releases: list[dict]) -> tuple[ModuleType, list[tuple[str, ...]]]:
        """
        Writes the scratch manifest, loads the task from the worktree root,
        and replaces its `check_output` with one that records each command
        and answers it with the stdout the task reads.
        """
        version  = "0.2.0"
        defaults = {
            "body"     : "",
            "tag_name" : version,
            "url"      : "https://example.invalid/r"
        }
        (tmp_path / "pyproject.toml").write_text(
            f'[project]\nversion = "{version}"\n',
            encoding = "utf-8"
        )
        monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
        module   = load_task(".mise/tasks/gha/cut.py")
        commands = []
        listing  = "".join(
            f"{dumps(defaults | release)}\n" for release in releases
        )

        def record(command: tuple[str, ...], **_) -> str:
            """
            Records `command` and returns the stdout the task reads from it.
            """
            commands.append(command)
            if any("generate-notes" in argument for argument in command):
                return notes
            if command[:2] == ("gh", "api"):
                return listing
            return "https://example.invalid/r\n"

        monkeypatch.chdir(tmp_path)
        monkeypatch.setattr(module, "check_output", record)
        return module, commands

    return load


@mark.parametrize(
    "releases, state, code",
    [
        ([], "created", 0),
        ([{"draft": True}], "refreshed", 0),
        ([{"draft": False}], "denied", 1),
        ([{"draft": True, "tag_name": "0.1.0"}], "created", 0)
    ]
)
def test_the_path_follows_the_release_carrying_the_version(
    capsys   : CaptureFixture[str],
    code     : int,
    cut      : Loader,
    releases : list[dict],
    state    : str
):
    """
    Asserts that a version no release carries is created, a version an
    existing draft carries is refreshed, a version a published release
    carries is denied with a nonzero status, and a draft for some other
    version leaves this one created.
    """
    module, _ = cut(releases)

    assert module.maintain() == code
    assert f"state={state}" in capsys.readouterr().out


def test_a_created_draft_asks_github_for_its_notes(cut: Loader):
    """
    Asserts that the create call carries `--generate-notes`, so a new draft
    opens on the list GitHub renders rather than on an empty body.
    """
    module, commands = cut([])

    module.maintain()

    assert "--generate-notes" in release_call(commands, "create")


@mark.parametrize(
    "releases, verb",
    [([], "create"), ([{"draft": True}], "edit")]
)
def test_both_paths_record_main_as_the_place_the_tag_lands(
    cut      : Loader,
    releases : list[dict],
    verb     : str
):
    """
    Asserts that the created draft and the refreshed one each pass `main`
    as the target, leaving the tag to land on whatever `main` holds when the
    draft is published.
    """
    module, commands = cut(releases)

    module.maintain()
    command = release_call(commands, verb)

    assert command[command.index("--target") + 1] == "main"


def test_a_draft_carrying_no_notes_still_refreshes(cut: Loader):
    """
    Asserts that a draft GitHub reports with a null body is refreshed with
    the generated notes alone, rather than failing on a body that is not
    a string.
    """
    module, commands = cut([{"body": None, "draft": True}])

    module.maintain()
    edit = release_call(commands, "edit")

    assert edit[edit.index("--notes") + 1].startswith("<!-- Release notes")


def test_a_failed_listing_read_stops_the_run(cut: Loader, monkeypatch: MonkeyPatch):
    """
    Asserts that a read the repository refuses raises rather than falling
    through to the create path, since a listing that failed says nothing
    about whether a release already carries the version.
    """
    module, _ = cut([])

    def refuse(command: tuple[str, ...], **_):
        """
        Fails every call the way a refused `gh` read does.
        """
        raise CalledProcessError(1, command)

    monkeypatch.setattr(module, "check_output", refuse)

    with raises(CalledProcessError):
        module.maintain()


def test_a_published_release_denies_a_draft_sharing_its_version(cut: Loader):
    """
    Asserts that a draft carrying an already-published version is denied
    rather than refreshed, since a draft reserves no tag and the listing can
    hold both for one version.
    """
    module, commands = cut(
        [
            {"draft": True},
            {"draft": False}
        ]
    )

    assert module.maintain() == 1
    assert not [
        command for command in commands if command[:3] == ("gh", "release", "edit")
    ]


def test_a_published_version_is_denied_without_a_write(
    capsys : CaptureFixture[str],
    cut    : Loader
):
    """
    Asserts that a published release for the version fails the task with an
    error annotation naming the version bump as the fix, and that no command
    writes to the release.
    """
    module, commands = cut([{"draft": False}])

    assert module.maintain() == 1

    annotation = capsys.readouterr().err

    assert "::error::0.2.0 is already published" in annotation
    assert "[project].version" in annotation
    assert not [
        recorded
        for recorded in commands
        if recorded[:2] == ("gh", "release") and recorded[2] in ("create", "edit")
    ]


def test_a_refresh_keeps_the_context_written_above_the_generated_notes(cut: Loader):
    """
    Asserts that the notes written onto an existing draft open with whatever
    sat above the comment GitHub marks its generated notes with, carry the
    notes GitHub renders now, and drop the list the draft carried before.
    """
    context          = "Two sentences of context.\n\n"
    generated        = "<!-- Release notes generated using configuration in x -->\n"
    module, commands = cut(
        [
            {
                "body"  : f"{context}{generated}\n## What's Changed\n* stale\n",
                "draft" : True
            }
        ]
    )

    module.maintain()
    edit  = release_call(commands, "edit")
    notes = edit[edit.index("--notes") + 1]

    assert notes.startswith(context)
    assert "* fresh" in notes
    assert "* stale" not in notes


def test_a_refresh_renders_its_notes_against_main(cut: Loader):
    """
    Asserts that the notes request names `main` as the commitish, which the
    endpoint needs while no tag carries the version.
    """
    module, commands = cut([{"draft": True}])

    module.maintain()
    request = next(
        command
        for command in commands
        if any("generate-notes" in argument for argument in command)
    )

    assert "target_commitish=main" in request


def test_the_listing_read_pages_through_every_release(cut: Loader):
    """
    Asserts that the release listing is read with `--paginate`, so a
    repository holding more than one page of releases never looks as if it
    carries none for the version.
    """
    module, commands = cut([])

    module.maintain()
    listing = next(
        command for command in commands if "repos/{owner}/{repo}/releases" in command
    )

    assert "--paginate" in listing
