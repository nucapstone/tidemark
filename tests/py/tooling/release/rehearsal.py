"""
Rehearses the steps `tidemark.tooling.release.workflow` takes once a release
is published. Real `git` and `uv` write to a bare `origin` and its clone,
both refusing every branch name the repository refuses, and `gh` gives the
answers GitHub gave once `2.0.0` was published.
"""

from collections.abc      import Callable
from common.release_stubs import make_snapshot
from graphql              import GraphQLSchema, parse, validate
from json                 import dumps, loads
from os                import devnull, environ
from pathlib           import Path
from pytest            import MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from subprocess import CalledProcessError

from tidemark.sources.storage            import oci
from tidemark.tooling.release.hub        import DefaultShell, GitHubHub
from tidemark.tooling.release.milestones import RELEASES_JSON, update_releases_manifest
from tidemark.tooling.release.state      import ExitCode, Stage
from tidemark.tooling.release.workflow   import (
    ReleaseOptions,
    ReleaseResult,
    ReleaseWorkflow
)

API        = ["gh", "api"]
BRANCH     = "731/version-bump"
LISTING    = ["--paginate", "--slurp"]
REPOSITORY = "nucapstone/tidemark"
TITLE      = "Bump the package to `2.1.0` so each merge refreshes the release draft"
pytestmark = mark.reads()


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


def assert_bumped(origin: Path, published: Path):
    """
    Asserts `origin`'s bump branch declares `2.1.0` and records `2.0.0`, its
    `main` still where `published` holds it.
    """
    shell = DefaultShell()
    assert shell.git("rev-parse", "main", cwd=origin) == shell.git(
        "rev-parse",
        "main",
        cwd = published
    )
    assert 'version = "2.1.0"' in shell.git(
        "show",
        f"{BRANCH}:pyproject.toml",
        cwd = origin
    )
    assert [
        entry["tag"]
        for entry in loads(
            shell.git("show", f"{BRANCH}:{RELEASES_JSON}", cwd=origin)
        )
    ] == ["2.0.0", "1.5.0"]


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
def numbered() -> bool:
    """
    Whether the bump issue is filed before the release.
    """
    return True


@fixture
def published(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    numbered    : bool,
    tmp_path    : Path
) -> Path:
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
        ("tag", "2.0.0"),
        ("push", "--quiet", "origin", "main", "2.0.0")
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
        times = 6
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
                *([item("I_kwDOUafegc8AAAABr_CCPw", 731, TITLE)] if numbered else []),
                item(
                    milestone = 12,
                    node_id   = "I_kwDOUafegc8AAAABnSh6vg",
                    number    = 585,
                    title     = "Revise"
                )
            ]
        ],
        times = 6
    )
    answered(
        fp,
        "issues?milestone=11&state=closed",
        *LISTING,
        times = 4,
        held  = [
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
        "issues?milestone=12&state=closed",
        *LISTING,
        held  = [[]],
        times = 4
    )
    fp.register(
        ["gh", "issue", "create", fp.any()],
        occurrences = 4,
        stdout      = f"https://github.com/{REPOSITORY}/issues/731"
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
        ],
        times = 4
    )
    fp.register(
        ["gh", "release", "verify", "2.0.0", "--repo", REPOSITORY],
        occurrences = 4
    )
    answered(
        fp    = fp,
        held  = {"node_id": "MI_kwDOUafegc4BP0pM"},
        path  = "milestones/12",
        times = 4
    )
    fp.register([*API, "graphql", "-f", fp.any()], occurrences=4, stdout="{}")
    answered(
        fp    = fp,
        held  = [],
        path  = f"pulls?state=open&head=nucapstone:{BRANCH}&base=main",
        times = 4
    )

    def create_pull_request(process: FakePopen):
        refusal = tmp_path / "refuse-pull-request"
        if refusal.exists():
            refusal.rename(refusal.with_suffix(".junk"))
            process.returncode = 1

    fp.register(
        ["gh", "pr", "create", fp.any()],
        callback    = create_pull_request,
        occurrences = 4,
        stdout      = f"https://github.com/{REPOSITORY}/pull/740"
    )
    answered(
        fp,
        "milestones/11",
        "--method",
        "PATCH",
        "--input",
        "-",
        held  = {},
        times = 4
    )

    return checkout


def push_by_hand(branch: str, checkout: Path, *, bumped: bool):
    """
    Commits the bump to `2.1.0`, or a note where not `bumped`, to `branch`
    in `checkout`, and pushes it to `origin`. The message names `branch`, so
    one change made to two branches in the same second is two commits.
    """
    shell = DefaultShell()
    shell.git("switch", "--quiet", branch, cwd=checkout)
    if bumped:
        shell.run(
            ["uv", "version", "2.1.0", "--no-locked", "--no-sync"],
            check = True,
            cwd   = checkout
        )
    else:
        (checkout / "NOTES.md").write_text("by hand\n", encoding="utf-8")
    shell.git("add", "--all", cwd=checkout)
    shell.git("commit", "--quiet", "--message", f"by hand on {branch}", cwd=checkout)
    shell.git("push", "--quiet", "origin", branch, cwd=checkout)


@mark.parametrize(
    "linked",
    [
        param(True, id="issue-branch-on-origin"),
        param(False, id="no-issue-branch")
    ]
)
def test_the_steps_after_publishing_reach_done(
    fp            : FakeProcess,
    github_schema : GraphQLSchema,
    linked        : bool,
    published     : Path,
    tmp_path      : Path
):
    """
    Asserts a published release moves the open milestone items with
    mutations GitHub's schema accepts, pushes the bump to the bump issue's
    branch, opens its pull request, and closes the milestone, `main`
    unchanged.
    """
    shell = DefaultShell()
    if linked:
        shell.git("push", "--quiet", "origin", f"main:{BRANCH}", cwd=published)

    result = release(published, tmp_path)()

    assert (result.exit_code, result.stage) == (ExitCode.OK, Stage.DONE), (
        result.messages
    )
    assert result.state.rollover.moved_items == (731, 732, 733)
    assert [
        validate(github_schema, parse(call[-1].removeprefix("query=")))
        for call in fp.calls
        if list(call[:3]) == [*API, "graphql"]
    ] == [[]]

    origin   = tmp_path / "origin.git"
    branches = shell.git(
        "for-each-ref",
        "--format=%(refname:short)",
        "refs/heads",
        cwd = origin
    )
    assert branches == f"{BRANCH}\nmain"
    assert_bumped(origin, published)
    assert shell.git("diff", "--name-only", "main", BRANCH, cwd=origin) == (
        f"{RELEASES_JSON}\npyproject.toml\nuv.lock"
    )
    assert 'version = "2.1.0"' in shell.git("show", f"{BRANCH}:uv.lock", cwd=origin)

    [creation] = [call for call in fp.calls if list(call[:3]) == ["gh", "pr", "create"]]
    head, title, body = (
        creation[creation.index(flag) + 1] for flag in ("--head", "--title", "--body")
    )
    assert (head, title) == (BRANCH, f"[731] {TITLE}")
    assert body.endswith("- Closes #731\n")


@mark.parametrize("numbered", [False])
def test_a_release_with_no_bump_issue_files_it_and_numbers_the_branch_after_it(
    fp        : FakeProcess,
    published : Path,
    tmp_path  : Path
):
    """
    Asserts a published release with no bump issue files one, assigned to
    whoever runs it, and pushes the bump to the branch it numbers.
    """
    result = release(published, tmp_path)()

    assert (result.exit_code, result.stage) == (ExitCode.OK, Stage.DONE), (
        result.messages
    )
    [filed] = [call for call in fp.calls if list(call[:3]) == ["gh", "issue", "create"]]
    assert [
        filed[filed.index(flag) + 1]
        for flag in ("--title", "--assignee", "--milestone")
    ] == [TITLE, "@me", "2.1"]
    assert_bumped(tmp_path / "origin.git", published)


def release(
    published : Path,
    tmp_path  : Path,
    *,
    dry_run   : bool = False
) -> Callable[[], ReleaseResult]:
    """
    Gives one run of the release over `published`, each call resuming from
    the state the last one saved.
    """
    layout, snapshot = make_snapshot(tmp_path)

    return ReleaseWorkflow(
        cache_root   = tmp_path / "cache",
        checkout     = published,
        hub          = GitHubHub(repository=REPOSITORY),
        journal_path = tmp_path / "journal.json",
        layout       = layout,
        options      = ReleaseOptions(approve_notes=True, dry_run=dry_run),
        packs_dir    = tmp_path / "packs",
        snapshot     = snapshot
    ).run


@mark.parametrize(
    ("linked", "by_hand", "listed", "commit", "moved"),
    [
        param(
            False,
            None,
            "the releases.json entry for 2.0.0",
            f"chore(build): record 2.0.0 in releases.json\n\n{RELEASES_JSON}",
            False,
            id = "no-branch-on-origin"
        ),
        param(
            True,
            None,
            "the releases.json entry for 2.0.0",
            f"chore(build): record 2.0.0 in releases.json\n\n{RELEASES_JSON}",
            False,
            id = "branch-level-with-the-old-main"
        ),
        param(
            True,
            False,
            "pyproject.toml, uv.lock, and the releases.json entry for 2.0.0",
            "chore(build): bump version to 2.1.0 after 2.0.0\n\n"
            f"{RELEASES_JSON}\npyproject.toml\nuv.lock",
            True,
            id = "branch-one-commit-ahead"
        ),
        param(
            True,
            True,
            "the releases.json entry for 2.0.0",
            f"chore(build): record 2.0.0 in releases.json\n\n{RELEASES_JSON}",
            True,
            id = "branch-bumped-before-main"
        )
    ]
)
def test_a_bump_put_on_main_by_hand_still_records_the_release(
    by_hand   : bool | None,
    commit    : str,
    fp        : FakeProcess,
    linked    : bool,
    listed    : str,
    moved     : bool,
    published : Path,
    tmp_path  : Path
):
    """
    Asserts a rerun finding `main` moved to `2.1.0` by hand, its
    `releases.json` without `2.0.0`, records the release on the bump branch.
    `--dry-run` lists the files that commit changes, and the pull request
    names the move to `2.1.0` only where the branch makes it, never as a
    second bump.
    """
    shell  = DefaultShell()
    origin = tmp_path / "origin.git"
    if linked:
        shell.git("push", "--quiet", "origin", f"main:{BRANCH}", cwd=published)
    if by_hand is not None:
        push_by_hand(BRANCH, published, bumped=by_hand)
    hook = origin / "hooks" / "pre-receive"
    hook.write_text("#!/bin/sh\nexit 1\n")
    hook.chmod(0o755)
    release(published, tmp_path)()
    hook.rename(hook.with_suffix(".junk"))
    push_by_hand("main", published, bumped=True)

    dry    = release(published, tmp_path, dry_run=True)()
    result = release(published, tmp_path)()

    assert [line for line in dry.messages if line.startswith("would push `")] == [
        f"would push `{BRANCH}` with {listed}"
    ]
    assert (result.exit_code, result.stage) == (ExitCode.OK, Stage.DONE), (
        result.messages
    )
    assert_bumped(origin, published)
    assert commit == shell.git(
        "show",
        "--format=%s",
        "--name-only",
        BRANCH,
        cwd = origin
    )
    [creation] = [call for call in fp.calls if list(call[:3]) == ["gh", "pr", "create"]]
    body       = creation[creation.index("--body") + 1]
    assert "Bumps the package" not in body
    assert ("pyproject.toml" in body) is moved


@mark.parametrize(
    ("numbered", "writes"),
    [
        param(True, ["move", "push", "open", "close"], id="bump-issue-open"),
        param(False, ["move", "file", "push", "open", "close"], id="no-bump-issue")
    ]
)
def test_a_dry_run_of_the_rehearsal_names_each_write_and_sends_none(
    fp        : FakeProcess,
    published : Path,
    tmp_path  : Path,
    writes    : list[str]
):
    """
    Asserts `--dry-run` over a published release, its next milestone open,
    names each write of the rollover, filing the bump issue only where none
    is open, sends no `gh` write, and moves no ref on `origin`.
    """
    shell  = DefaultShell()
    origin = tmp_path / "origin.git"
    held   = shell.git("for-each-ref", cwd=origin)

    result = release(published, tmp_path, dry_run=True)()

    assert result.exit_code == ExitCode.WAITING, result.messages
    assert [
        message.split()[1]
        for message in result.messages
        if message.startswith("would ")
    ] == writes
    assert [
        call
        for call in fp.calls
        if call[0] == "gh"
        and (call[1] != "api" or {"--method", "graphql"}.intersection(call))
    ] == []
    assert shell.git("for-each-ref", cwd=origin) == held


@mark.parametrize(
    ("recorded", "pushes"),
    [
        param(True, [], id="branch-holds-both"),
        param(
            False,
            [f"would push `{BRANCH}` with the releases.json entry for 2.0.0"],
            id = "branch-lacks-the-release"
        )
    ]
)
def test_a_dry_run_lists_only_the_push_a_bumped_branch_on_origin_lacks(
    published : Path,
    pushes    : list[str],
    recorded  : bool,
    tmp_path  : Path
):
    """
    Asserts `--dry-run` fetches a bump branch `origin` holds at `2.1.0`,
    listing no push where the branch records the release and only the
    `releases.json` entry where it does not.
    """
    shell, worktree = DefaultShell(), tmp_path / "held"
    shell.git(
        "worktree",
        "add",
        "--quiet",
        "-b",
        BRANCH,
        str(worktree),
        cwd = published
    )
    shell.run(
        ["uv", "version", "2.1.0", "--no-locked", "--no-sync"],
        check = True,
        cwd   = worktree
    )
    if recorded:
        update_releases_manifest(
            checkout    = worktree,
            published   = "2026-12-25T00:00:00Z",
            tag         = "2.0.0",
            total_bytes = 1
        )
    shell.git("commit", "--all", "--quiet", "--message", "by hand", cwd=worktree)
    shell.git("push", "--quiet", "origin", BRANCH, cwd=worktree)

    result = release(published, tmp_path, dry_run=True)()

    assert [
        line for line in result.messages if line.startswith("would push `")
    ] == pushes


def test_a_machine_with_no_git_is_told_to_install_it(
    monkeypatch : MonkeyPatch,
    published   : Path,
    tmp_path    : Path
):
    """
    Asserts the error a real missing `git` raises ends the run naming it.
    """
    monkeypatch.setenv("PATH", str(tmp_path / "bare"))

    result = release(published, tmp_path)()

    assert result.messages[-2] == "`git` is not installed or not on `PATH`."


def test_the_rehearsal_refuses_a_branch_named_outside_the_form(published: Path):
    """
    Asserts the clone refuses a `release/` branch name, so the rehearsal
    fails on any branch the repository would not accept.
    """
    with raises(CalledProcessError):
        DefaultShell().git("branch", "release/bump-2.1.0", cwd=published)


@mark.parametrize(
    ("bumped", "held", "pushed"),
    [
        param(True, False, True, id="pushed-bump-without-the-release"),
        param(False, False, True, id="pushed-other-commits"),
        param(False, True, False, id="branch-held-by-another-worktree"),
        param(False, False, False, id="unpushed-local-branch")
    ]
)
def test_a_branch_made_by_hand_leaves_the_release_able_to_finish(
    bumped    : bool,
    held      : bool,
    published : Path,
    pushed    : bool,
    tmp_path  : Path
):
    """
    Asserts a bump branch a person made before the release still ends in one
    recording the release, their commits kept locally, and on `origin` where
    they had pushed them.
    """
    shell, worktree = DefaultShell(), tmp_path / "held"
    shell.git(
        "worktree",
        "add",
        "--quiet",
        "-b",
        BRANCH,
        str(worktree),
        cwd = published
    )
    if bumped:
        shell.run(
            ["uv", "version", "2.1.0", "--no-locked", "--no-sync"],
            check = True,
            cwd   = worktree
        )
    else:
        (worktree / "NOTES.md").write_text("by hand\n", encoding="utf-8")
    shell.git("add", "--all", cwd=worktree)
    shell.git("commit", "--quiet", "--message", "chore: by hand", cwd=worktree)
    by_hand = shell.git("rev-parse", "HEAD", cwd=worktree)
    if pushed:
        shell.git("push", "--quiet", "origin", BRANCH, cwd=worktree)
    if not held:
        shell.git("worktree", "remove", str(worktree), cwd=published)

    result = release(published, tmp_path)()

    assert (result.exit_code, result.stage) == (ExitCode.OK, Stage.DONE), (
        result.messages
    )
    origin = tmp_path / "origin.git"
    assert_bumped(origin, published)
    assert shell.git("rev-parse", BRANCH, cwd=published) == by_hand
    if pushed:
        shell.git("merge-base", "--is-ancestor", by_hand, BRANCH, cwd=origin)


@mark.parametrize("refused", ["push", "pull-request"])
def test_a_step_that_fails_after_publishing_finishes_on_a_rerun(
    published : Path,
    refused   : str,
    tmp_path  : Path
):
    """
    Asserts a run whose push or pull request is refused stops short of done,
    and the next run over its saved state finishes the bump.
    """
    origin = tmp_path / "origin.git"
    hook   = origin / "hooks" / "pre-receive"
    if refused == "push":
        hook.write_text("#!/bin/sh\nexit 1\n")
        hook.chmod(0o755)
    else:
        (tmp_path / "refuse-pull-request").touch()

    first = release(published, tmp_path)()
    if refused == "push":
        hook.rename(hook.with_suffix(".junk"))
    second = release(published, tmp_path)()

    assert (first.exit_code, first.messages[-2:]) == (
        ExitCode.ERROR,
        (
            "Rerun to resume.",
            "2.0.0 is published, and its version bump is still owed. Run "
            "`mise release` to finish it."
        )
    )
    assert (second.exit_code, second.stage) == (ExitCode.OK, Stage.DONE), (
        second.messages
    )
    assert_bumped(origin, published)
