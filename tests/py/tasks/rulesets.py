"""
Pins the `gh` commands the rulesets task sends for each ruleset it declares
and for each setting `.github/settings.toml` declares, beside what it reads
from the checkout, loading the task and answering every command through
`pytest-subprocess`, so no test reaches GitHub.
"""

from common.tasks      import Lister, ManifestWriter, TaskLoader
from functools         import partial
from json              import loads
from pathlib           import Path
from pydantic          import ValidationError
from pytest            import Config, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from task_io           import GhCall
from types             import ModuleType

from tidemark.tooling.repo.tree import Tree


@fixture
def rulesets(load_task: TaskLoader) -> ModuleType:
    """
    Loads the rulesets task as a module.
    """
    return load_task(".mise/tasks/gha/sync/rulesets.py")


@fixture
def written(manifest: ManifestWriter, rulesets: ModuleType) -> Path:
    """
    Writes a settings file declaring each table `Settings` holds, beside
    a manifest naming the homepage and two keywords, into the working
    directory `manifest` enters.

    Returns:
        The settings file.
    """
    manifest(
        '[project]\nkeywords = ["tides", "swot"]\n\n'
        '[project.urls]\nHomepage = "https://tidemark.fyi/"\n'
    )
    settings = rulesets.Settings.file
    settings.parent.mkdir()
    settings.write_text(
        "[actions]\nenabled = true\n\n"
        '[pages]\nbuild_type = "workflow"\n\n'
        "[repository]\nhas_wiki = false\n\n"
        "[switches]\nvulnerability-alerts = true\n\n"
        '[workflow]\ndefault_workflow_permissions = "read"\n',
        encoding = "utf-8"
    )
    return settings


def test_apply_updates_a_carried_ruleset_and_creates_a_missing_one(
    fp       : FakeProcess,
    listed   : Lister,
    rulesets : ModuleType
):
    """
    Asserts that a ruleset the repository already carries on any page of its
    listing is sent as a `PUT` to its id and one the repository lacks as a
    `POST`, each with the body its table declares, key for key.
    """
    main = {"enforcement": "active", "name": "main", "target": "branch"}
    tags = {"enforcement": "active", "name": "tags", "target": "tag"}
    sent = {}
    fp.register(
        [
            "gh", "api",
            f"{GhCall.repository}/rulesets/7",
            "--method", "PUT", "--input", "-"
        ],
        stdin_callable = partial(sent.__setitem__, "PUT")
    )
    fp.register(
        [
            "gh", "api",
            f"{GhCall.repository}/rulesets",
            "--method", "POST", "--input", "-"
        ],
        stdin_callable = partial(sent.__setitem__, "POST")
    )

    listed(
        "rulesets",
        [{"enforcement": "active", "id": 3, "name": "release"}],
        [{"enforcement": "active", "id": 7, "name": "main"}]
    )
    rulesets.Rulesets(declared={"main": main, "tags": tags}).apply()

    assert {method: loads(body) for method, body in sent.items()} == {
        "POST" : tags,
        "PUT"  : main
    }


@mark.parametrize(
    "found, method, site",
    [
        param(
            0,
            "PUT",
            {"build_type": "workflow", "cname": "tidemark.fyi", "https_enforced": True},
            id = "a site the repository has"
        ),
        param(1, "POST", {"build_type": "workflow"}, id="a site it lacks")
    ]
)
def test_settings_send_every_setting_in_order(
    fp       : FakeProcess,
    found    : int,
    method   : str,
    site     : dict,
    rulesets : ModuleType
):
    """
    Asserts that the task sends, in this order, the repository body with
    the domain as its homepage, the topics, each switched endpoint as a
    `PUT` where it is on and a `DELETE` where it is off, and the Actions and
    workflow token bodies, then updates the Pages site with its whole body
    and the domain where the probe of it succeeds and creates it from its
    build type alone where the probe fails.
    """
    repository = GhCall.repository
    probing    = ["gh", "api", f"{repository}/pages"]
    commands   = [
        ["gh", "api", repository, "--method", "PATCH", "--input", "-"],
        ["gh", "api", f"{repository}/topics", "--method", "PUT", "--input", "-"],
        ["gh", "api", f"{repository}/automated-security-fixes", "--method", "DELETE"],
        ["gh", "api", f"{repository}/immutable-releases", "--method", "PUT"],
        ["gh", "api", f"{repository}/vulnerability-alerts", "--method", "PUT"],
        [
            "gh", "api",
            f"{repository}/actions/permissions",
            "--method", "PUT", "--input", "-"
        ],
        [
            "gh", "api",
            f"{repository}/actions/permissions/workflow",
            "--method", "PUT", "--input", "-"
        ],
        probing,
        ["gh", "api", f"{repository}/pages", "--method", method, "--input", "-"]
    ]
    sent = {}
    for command in commands:
        fp.register(
            command,
            returncode     = found if command == probing else 0,
            stdin_callable = partial(sent.__setitem__, command[2])
        )

    rulesets.Settings(
        actions    = {"enabled": True},
        domain     = "tidemark.fyi",
        pages      = {"build_type": "workflow", "https_enforced": True},
        repository = {"has_wiki": False},
        switches   = {
            "automated-security-fixes" : False,
            "immutable-releases"       : True,
            "vulnerability-alerts"     : True
        },
        topics   = ["tides", "swot"],
        workflow = {"default_workflow_permissions": "read"}
    ).apply()

    assert list(fp.calls) == commands
    assert {path: loads(body) for path, body in sent.items()} == {
        f"{repository}/pages"               : site,
        f"{repository}/actions/permissions" : {"enabled": True},
        f"{repository}/actions/permissions/workflow": {
            "default_workflow_permissions": "read"
        },
        f"{repository}/topics" : {"names": ["tides", "swot"]},
        repository             : {"has_wiki": False, "homepage": "tidemark.fyi"}
    }


def test_read_holds_each_ruleset_as_its_table_writes_it(
    rulesets : ModuleType,
    written  : Path
):
    """
    Asserts that the task reads each table under `rulesets` in the settings
    as it is written, keyed by the table's name, and leaves it out of the
    settings.
    """
    with written.open("a", encoding="utf-8") as file:
        file.write('\n[rulesets.tags]\nname = "tags"\n')

    assert rulesets.Rulesets.read(Tree()).declared == {"tags": {"name": "tags"}}
    assert "rulesets" not in rulesets.Settings.read(Tree()).model_dump()


def test_read_refuses_a_table_the_settings_do_not_declare(
    rulesets : ModuleType,
    written  : Path
):
    """
    Asserts that a table `Settings` does not declare, such as a misspelled
    one, fails the read rather than being dropped unsent.
    """
    with written.open("a", encoding="utf-8") as file:
        file.write("\n[switch]\nvulnerability-alerts = true\n")

    with raises(ValidationError, match="switch"):
        rulesets.Settings.read(Tree())


@mark.usefixtures("written")
def test_read_holds_the_tables_beside_the_bare_domain_and_the_keywords(
    rulesets: ModuleType
):
    """
    Asserts that the task holds each table `.github/settings.toml`
    declares as written, beside the bare domain of the `Homepage` address,
    with the scheme and the closing slash stripped, and the topics
    `[project].keywords` lists.
    """
    assert rulesets.Settings.read(Tree()).model_dump() == {
        "domain"     : "tidemark.fyi",
        "actions"    : {"enabled": True},
        "pages"      : {"build_type": "workflow"},
        "repository" : {"has_wiki": False},
        "switches"   : {"vulnerability-alerts": True},
        "topics"     : ["tides", "swot"],
        "workflow"   : {"default_workflow_permissions": "read"}
    }


def test_the_shipped_rulesets_send_the_bodies_their_json_files_held(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    rulesets     : ModuleType
):
    """
    Asserts that the rulesets the checkout ships read as the bodies the
    `main.json` and `tags.json` files held before they folded into the
    settings, so the task sends GitHub the rulesets it sent then.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    assert rulesets.Rulesets.read(Tree()).declared == {
        "main" : {
            "enforcement"   : "active",
            "name"          : "main branch protection",
            "target"        : "branch",
            "bypass_actors" : [],
            "conditions"    : {
                "ref_name": {"exclude": [], "include": ["refs/heads/main"]}
            },
            "rules"         : [
                {
                    "type"       : "pull_request",
                    "parameters" : {
                        "dismiss_stale_reviews_on_push" : False,
                        "require_code_owner_review"     : False,
                        "require_extra_approval_for_unattributed_changes": True,
                        "require_last_push_approval"        : False,
                        "required_approving_review_count"   : 0,
                        "required_review_thread_resolution" : False,
                        "allowed_merge_methods"             : ["squash"],
                        "required_reviewers"                : []
                    }
                },
                {"type": "required_linear_history"},
                {"type": "deletion"},
                {
                    "type"       : "required_status_checks",
                    "parameters" : {
                        "do_not_enforce_on_create"             : False,
                        "strict_required_status_checks_policy" : True,
                        "required_status_checks"               : [
                            {"context": "⚓ All Clear", "integration_id": 15368}
                        ]
                    }
                },
                {"type": "non_fast_forward"}
            ]
        },
        "tags" : {
            "enforcement"   : "active",
            "name"          : "release tag protection",
            "target"        : "tag",
            "bypass_actors" : [],
            "conditions"    : {"ref_name": {"exclude": [], "include": ["~ALL"]}},
            "rules"         : [{"type": "update"}, {"type": "deletion"}]
        }
    }


def test_the_shipped_settings_take_the_site_s_bare_domain(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    rulesets     : ModuleType
):
    """
    Asserts that the settings the checkout ships read as `Settings`, with
    `tidemark.fyi`, the bare domain of the `Homepage` address, as the domain
    the task sends as the homepage and as the Pages site's domain.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    assert rulesets.Settings.read(Tree()).domain == "tidemark.fyi"
