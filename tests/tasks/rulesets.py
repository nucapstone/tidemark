"""
Pins the `gh` commands the rulesets task sends for each ruleset it declares,
loading the task and answering every command through `pytest-subprocess`, so
no test reaches GitHub.
"""

from collections.abc   import Callable
from json              import dumps, loads
from pytest            import mark
from pytest_subprocess import FakeProcess
from types             import ModuleType


@mark.parametrize(
    "live, sent_to",
    [
        (
            [],
            [
                "gh", "api", "repos/{owner}/{repo}/rulesets", "--method",
                "POST", "--input", "-"
            ]
        ),
        (
            [{"id": 7, "name": "tags"}],
            [
                "gh", "api", "repos/{owner}/{repo}/rulesets/7", "--method",
                "PUT", "--input", "-"
            ]
        )
    ],
    ids = ["a missing ruleset", "a carried ruleset"]
)
def test_a_ruleset_is_sent_as_its_file_declares_it(
    fp        : FakeProcess,
    live      : list[dict],
    load_task : Callable[[str], ModuleType],
    sent_to   : list[str]
):
    """
    Asserts that a ruleset is created or updated with the body its file
    declares, key for key, and that its name comes from that body.
    """
    declared = {"enforcement": "active", "name": "tags", "target": "tag"}
    sent     = []
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/rulesets", "--method", "GET"],
        stdout = dumps(live)
    )
    fp.register(sent_to, stdin_callable=sent.append)
    rulesets = load_task(".mise/tasks/gha/sync/rulesets.py").Rulesets(
        declared = {"tags.json": declared},
        homepage = "https://tidemark.fyi/"
    )

    rulesets.apply()

    assert [ruleset.name for ruleset in rulesets.declared.values()] == ["tags"]
    assert [loads(each) for each in sent] == [declared]


def test_apply_updates_a_carried_ruleset_and_creates_a_missing_one(
    fp        : FakeProcess,
    load_task : Callable[[str], ModuleType]
):
    """
    Asserts that a ruleset the repository already carries is sent as a `PUT`
    to its id, and one the repository lacks as a `POST`.
    """
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/rulesets", "--method", "GET"],
        stdout = dumps([{"id": 7, "name": "main"}])
    )
    fp.register(["gh", "api", fp.any()], occurrences=2)

    load_task(".mise/tasks/gha/sync/rulesets.py").Rulesets(
        declared = {"main.json": {"name": "main"}, "tags.json": {"name": "tags"}},
        homepage = "https://tidemark.fyi/"
    ).apply()

    assert list(fp.calls)[1:] == [
        [
            "gh", "api", "repos/{owner}/{repo}/rulesets/7", "--method",
            "PUT", "--input", "-"
        ],
        [
            "gh", "api", "repos/{owner}/{repo}/rulesets", "--method",
            "POST", "--input", "-"
        ]
    ]


@mark.parametrize(
    "probe, method",
    [(0, "PUT"), (1, "POST")],
    ids = ["a site the repository has", "a site it lacks"]
)
def test_configure_updates_a_pages_site_and_creates_a_missing_one(
    fp        : FakeProcess,
    load_task : Callable[[str], ModuleType],
    method    : str,
    probe     : int
):
    """
    Asserts that the Pages site is updated with a `PUT` where the probe of
    it succeeds, and created with a `POST` where it fails.
    """
    fp.register(["gh", "repo", "edit", fp.any()])
    fp.register(["gh", "api", "repos/{owner}/{repo}", fp.any()])
    fp.register(["gh", "api", "repos/{owner}/{repo}/actions/permissions", fp.any()])
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/actions/permissions/workflow", fp.any()]
    )
    fp.register(["gh", "api", "repos/{owner}/{repo}/pages"], returncode=probe)
    fp.register(["gh", "api", "repos/{owner}/{repo}/pages", fp.any()])

    load_task(".mise/tasks/gha/sync/rulesets.py").Rulesets(
        declared = {},
        homepage = "https://tidemark.fyi/"
    ).configure()

    assert list(fp.calls)[-1] == [
        "gh", "api", "repos/{owner}/{repo}/pages", "--method", method, "--input", "-"
    ]
