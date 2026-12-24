"""
Rehearses the steps `tidemark.tooling.release.workflow` takes once a release
is published. Real `git` and `uv` write to a bare `origin` and its clone,
both refusing every branch name the repository refuses, and `gh` gives the
answers GitHub gave once `2.0.0` was published.
"""

from common.release_stubs import make_snapshot
from graphql              import build_schema, parse, validate
from json                 import dumps, loads
from os                import devnull, environ
from pathlib           import Path
from pytest            import MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError

from tidemark.sources.storage            import oci
from tidemark.tooling.release.hub        import DefaultShell, GitHubHub
from tidemark.tooling.release.milestones import RELEASES_JSON
from tidemark.tooling.release.state      import ExitCode, Stage
from tidemark.tooling.release.workflow   import ReleaseOptions, ReleaseWorkflow

API        = ["gh", "api"]
BRANCH     = "731/version-bump"
LISTING    = ["--paginate", "--slurp"]
REPOSITORY = "nucapstone/tidemark"
TITLE      = "Bump the package to `2.1.0` so each merge refreshes the release draft"


def answered(
    fp     : FakeProcess,
    path   : str,
    *flags : str,
    held   : object,
    times  : int = 1
):
    """
    Answers `gh api` on `path` under the repository with `held`, `times`
    over.
    """
    fp.register(
        [*API, f"repos/{REPOSITORY}/{path}", *flags],
        occurrences = times,
        stdout      = dumps(held)
    )


def item(
    node_id   : str,
    number    : int,
    title     : str,
    *,
    milestone : int         = 11,
    **fields  : object
) -> dict[str, object]:
    """
    Gives one issue or pull request as GitHub's issue listing gives it.
    """
    return {
        "node_id"   : node_id,
        "number"    : number,
        "title"     : title,
        "labels"    : [{"name": "⛵ tooling"}],
        "milestone" : {"number": milestone},
        **fields
    }


@fixture
def published(fp: FakeProcess, monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Builds a bare `origin` and its clone at `2.0.0` under `tmp_path`, lets
    `git`, `prose`, and `uv` run, and answers each `gh` command the steps
    after publishing send.

    Returns:
        The clone.
    """
    for command in ("git", fp.program("prose"), "uv"):
        fp.pass_command([command, fp.any()], occurrences=100)

    monkeypatch.setattr(oci.DataPins, "at", lambda ref: None)
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", devnull)
    monkeypatch.setenv("GIT_CONFIG_SYSTEM", devnull)
    monkeypatch.setenv("UV_OFFLINE", "1")

    origin, checkout = tmp_path / "origin.git", tmp_path / "checkout"
    shell            = DefaultShell()
    shell.git("init", "--quiet", "--bare", "--initial-branch=main", str(origin))
    shell.git("init", "--quiet", "--initial-branch=main", str(checkout))

    for hooks in (origin / "hooks", checkout / ".git" / "hooks"):
        hook = hooks / "reference-transaction"
        hook.write_text(
            "#!/bin/sh\n"
            "test \"$1\" != prepared || ! grep ' refs/heads/' "
            "| grep -Evq ' refs/heads/(main|[0-9]+/[a-z0-9-]+)$'\n"
        )
        hook.chmod(0o755)

    for name, text in {
        ".github/release.yml": (
            "changelog:\n  categories:\n"
            "    - title: '⛵ Tooling'\n      labels: ['⛵ tooling']\n"
        ),
        "pyproject.toml": (
            '[project]\nname = "tidemark"\nrequires-python = ">=3.12"\n'
            'version = "2.0.0"\n'
        ),
        str(RELEASES_JSON): dumps(
            [{"bytes": 1, "published": "2026-10-01T00:00:00Z", "tag": "1.5.0"}]
        )
    }.items():
        (checkout / name).parent.mkdir(exist_ok=True, parents=True)
        (checkout / name).write_text(text, encoding="utf-8")

    shell.run(
        ["uv", "lock"],
        check = True,
        cwd   = checkout,
        env   = {key: value for key, value in environ.items() if key != "UV_LOCKED"}
    )
    for arguments in (
        ("config", "user.email", "release@example.invalid"),
        ("config", "user.name", "Release"),
        ("remote", "add", "origin", str(origin)),
        ("add", "--all"),
        ("commit", "--quiet", "--message", "chore(build): release 2.0.0"),
        ("push", "--quiet", "origin", "main")
    ):
        shell.git(*arguments, cwd=checkout)

    monkeypatch.setenv("UV_LOCKED", "1")

    answered(
        fp,
        "milestones?state=open",
        *LISTING,
        held = [
            [
                {"description": "", "number": 11, "title": "2.0"},
                {"description": "", "number": 12, "title": "2.1"}
            ]
        ],
        times = 2
    )
    answered(
        fp,
        "issues?state=open",
        *LISTING,
        held = [
            [
                item(
                    node_id      = "PR_kwDOUafegc8AAAABZ1Kq2A",
                    number       = 733,
                    pull_request = {},
                    title        = f"[731] {TITLE}"
                ),
                item("I_kwDOUafegc8AAAABr_jbxw", 732, "Carry a release through"),
                item("I_kwDOUafegc8AAAABr_CCPw", 731, TITLE),
                item(
                    milestone = 12,
                    node_id   = "I_kwDOUafegc8AAAABnSh6vg",
                    number    = 585,
                    title     = "Revise"
                )
            ]
        ],
        times = 2
    )
    answered(
        fp,
        "issues?milestone=11&state=closed",
        *LISTING,
        held = [
            [
                item(
                    node_id      = "PR_kwDOUafegc8AAAABZSoapg",
                    number       = 730,
                    pull_request = {"merged_at": "2026-12-24T11:20:58Z"},
                    title        = "[729] Make the recorded talk's page match the talk"
                )
            ]
        ]
    )
    answered(
        fp,
        "releases",
        *LISTING,
        held = [
            [
                {
                    "draft"    : False,
                    "html_url" : f"https://github.com/{REPOSITORY}/releases/tag/2.0.0",
                    "published_at" : "2026-12-24T13:01:59Z",
                    "tag_name"     : "2.0.0",
                    "assets"       : [
                        {"name": "NOTICE.md", "size": 30326},
                        {"name": "site.tar", "size": 72192000},
                        {"name": "talk-2.0.webm", "size": 2034371}
                    ]
                }
            ]
        ]
    )
    fp.register(["gh", "release", "verify", "2.0.0", "--repo", REPOSITORY])
    answered(fp, "milestones/12", held={"node_id": "MI_kwDOUafegc4BP0pM"})
    fp.register([*API, "graphql", "-f", fp.any()], stdout="{}")
    answered(fp, f"pulls?state=open&head=nucapstone:{BRANCH}&base=main", held=[])
    fp.register(
        ["gh", "pr", "create", fp.any()],
        stdout = f"https://github.com/{REPOSITORY}/pull/740"
    )
    answered(
        fp,
        "milestones/11",
        "--method",
        "PATCH",
        "--input",
        "-",
        held = {}
    )

    return checkout


@mark.parametrize(
    "linked",
    [
        param(True, id="issue-branch-on-origin"),
        param(False, id="no-issue-branch")
    ]
)
def test_the_steps_after_publishing_reach_done(
    fp        : FakeProcess,
    linked    : bool,
    published : Path,
    tmp_path  : Path
):
    """
    Asserts a published release moves the open milestone items with
    mutations GitHub's schema accepts, pushes the bump to the bump issue's
    branch, opens its pull request, and closes the milestone, `main`
    unchanged.
    """
    shell = DefaultShell()
    main  = shell.git("rev-parse", "HEAD", cwd=published)
    if linked:
        shell.git("push", "--quiet", "origin", f"main:{BRANCH}", cwd=published)
    layout, snapshot = make_snapshot(tmp_path)

    result = ReleaseWorkflow(
        cache_root   = tmp_path / "cache",
        checkout     = published,
        hub          = GitHubHub(repository=REPOSITORY),
        journal_path = tmp_path / "journal.json",
        layout       = layout,
        options      = ReleaseOptions(approve_notes=True),
        packs_dir    = tmp_path / "packs",
        snapshot     = snapshot
    ).run()

    assert (result.exit_code, result.stage) == (ExitCode.OK, Stage.DONE), (
        result.messages
    )
    assert result.state.rollover.moved_items == (731, 732, 733)
    schema = build_schema(
        (Path(__file__).parent / "fixtures" / "github.graphql").read_text("utf-8")
    )
    assert [
        validate(schema, parse(call[-1].removeprefix("query=")))
        for call in fp.calls
        if list(call[:3]) == [*API, "graphql"]
    ] == [[]]

    origin = tmp_path / "origin.git"
    assert shell.git("for-each-ref", "--format=%(refname:short)", cwd=origin) == (
        f"{BRANCH}\nmain"
    )
    assert shell.git("rev-parse", "main", cwd=origin) == main
    assert shell.git("diff", "--name-only", "main", BRANCH, cwd=origin) == (
        f"{RELEASES_JSON}\npyproject.toml\nuv.lock"
    )
    assert 'version = "2.1.0"' in shell.git("show", f"{BRANCH}:uv.lock", cwd=origin)
    assert [
        entry["tag"]
        for entry in loads(
            shell.git("show", f"{BRANCH}:{RELEASES_JSON}", cwd=origin)
        )
    ] == ["2.0.0", "1.5.0"]

    [creation] = [call for call in fp.calls if list(call[:3]) == ["gh", "pr", "create"]]
    head, title, body = (
        creation[creation.index(flag) + 1] for flag in ("--head", "--title", "--body")
    )
    assert (head, title) == (BRANCH, f"[731] {TITLE}")
    assert body.endswith("- Closes #731\n")


def test_the_rehearsal_refuses_a_branch_named_outside_the_form(published: Path):
    """
    Asserts the clone refuses the branch name the bump once took, so the
    rehearsal fails on any branch the repository would not accept.
    """
    with raises(CalledProcessError):
        DefaultShell().git("branch", "release/bump-2.1.0", cwd=published)
