"""
Pins the `gh` commands the rulesets task sends for each ruleset it declares
and for the repository settings the rulesets leave out, beside what it reads
from the checkout, loading the task and answering every command through
`pytest-subprocess`, so no test reaches GitHub.
"""

from collections.abc   import Callable
from functools         import partial
from json              import dumps, loads
from pathlib           import Path
from pytest            import MonkeyPatch, fixture, mark
from pytest_subprocess import FakeProcess
from types             import ModuleType

type Builder = Callable[..., object]


@fixture
def rulesets(fp: FakeProcess, load_task: Callable[[str], ModuleType]) -> Builder:
    """
    Answers the repository's ruleset listing through `fp`.

    Returns:
        A builder that loads the rulesets task and holds the rulesets it is
        given beside the site's homepage, with the listing naming the
        rulesets `live` poses as the ones the repository carries.
    """

    def build(declared: dict[str, dict], live: tuple[dict, ...] = ()) -> object:
        """
        Registers the listing's answer, then builds the rulesets.
        """
        fp.register(
            ["gh", "api", "repos/{owner}/{repo}/rulesets", "--method", "GET"],
            stdout = dumps(live)
        )
        return load_task(".mise/tasks/gha/sync/rulesets.py").Rulesets(
            declared = declared,
            homepage = "https://tidemark.fyi/"
        )

    return build


def test_apply_updates_a_carried_ruleset_and_creates_a_missing_one(
    fp       : FakeProcess,
    rulesets : Builder
):
    """
    Asserts that a ruleset the repository already carries is sent as a `PUT`
    to its id and one the repository lacks as a `POST`, each with the body
    its file declares, key for key.
    """
    main = {"enforcement": "active", "name": "main", "target": "branch"}
    tags = {"enforcement": "active", "name": "tags", "target": "tag"}
    sent = {}
    fp.register(
        [
            "gh", "api", "repos/{owner}/{repo}/rulesets/7", "--method",
            "PUT", "--input", "-"
        ],
        stdin_callable = partial(sent.__setitem__, "PUT")
    )
    fp.register(
        [
            "gh", "api", "repos/{owner}/{repo}/rulesets", "--method",
            "POST", "--input", "-"
        ],
        stdin_callable = partial(sent.__setitem__, "POST")
    )

    rulesets(
        {"main.json": main, "tags.json": tags},
        live = ({"id": 7, "name": "main"},)
    ).apply()

    assert {method: loads(body) for method, body in sent.items()} == {
        "POST" : tags,
        "PUT"  : main
    }


@mark.parametrize(
    "probe, method",
    [(0, "PUT"), (1, "POST")],
    ids = ["a site the repository has", "a site it lacks"]
)
def test_configure_sends_the_settings_the_rulesets_leave_out(
    fp       : FakeProcess,
    method   : str,
    probe    : int,
    rulesets : Builder
):
    """
    Asserts that the task sets the merge methods and the homepage through
    `gh repo edit`, then sends the squash commit, Actions, and workflow
    token settings, and updates the Pages site with a `PUT` where the probe
    of it succeeds and creates it with a `POST` where the probe fails.
    """
    sent = {}
    fp.register(
        [
            "gh", "repo",
            "edit", "--delete-branch-on-merge",
            "--enable-merge-commit=false", "--enable-rebase-merge=false",
            "--enable-squash-merge", "--homepage=https://tidemark.fyi/"
        ]
    )
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}", "--method", "PATCH", "--input", "-"],
        stdin_callable = partial(sent.__setitem__, "repository")
    )
    fp.register(
        [
            "gh", "api", "repos/{owner}/{repo}/actions/permissions", "--method",
            "PUT", "--input", "-"
        ],
        stdin_callable = partial(sent.__setitem__, "actions")
    )
    fp.register(
        [
            "gh", "api", "repos/{owner}/{repo}/actions/permissions/workflow",
            "--method", "PUT",
            "--input", "-"
        ],
        stdin_callable = partial(sent.__setitem__, "workflow")
    )
    fp.register(["gh", "api", "repos/{owner}/{repo}/pages"], returncode=probe)
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/pages", "--method", method, "--input", "-"],
        stdin_callable = partial(sent.__setitem__, "pages")
    )

    rulesets({}).configure()

    assert fp.call_count(["gh", "repo", "edit", fp.any()]) == 1
    assert {name: loads(body) for name, body in sent.items()} == {
        "actions": {
            "allowed_actions"      : "all",
            "enabled"              : True,
            "sha_pinning_required" : True
        },

        "pages": {"build_type": "workflow"},

        "repository": {
            "allow_update_branch"         : True,
            "squash_merge_commit_message" : "PR_BODY",
            "squash_merge_commit_title"   : "PR_TITLE"
        },

        "workflow": {
            "can_approve_pull_request_reviews" : False,
            "default_workflow_permissions"     : "read"
        }
    }


def test_read_holds_each_ruleset_beside_the_manifest_s_homepage(
    load_task   : Callable[[str], ModuleType],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the task reads each ruleset under `.github/rulesets/` as
    its file writes it, keyed by that file, beside the `Homepage` address
    the manifest in the working directory declares.
    """
    monkeypatch.chdir(tmp_path)
    Path(".github/rulesets").mkdir(parents=True)
    Path(".github/rulesets/tags.json").write_text('{"name": "tags"}', encoding="utf-8")
    Path("pyproject.toml").write_text(
        '[project.urls]\nHomepage = "https://example.test/"\n',
        encoding = "utf-8"
    )

    rulesets = load_task(".mise/tasks/gha/sync/rulesets.py").Rulesets.read()

    assert (rulesets.declared, rulesets.homepage) == (
        {Path(".github/rulesets/tags.json"): {"name": "tags"}},
        "https://example.test/"
    )
