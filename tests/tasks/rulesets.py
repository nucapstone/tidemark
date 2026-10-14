"""
Pins the `gh` commands the rulesets task sends for each ruleset it declares
and for each setting `.github/settings.toml` declares, beside what it reads
from the checkout, loading the task and answering every command through
`pytest-subprocess`, so no test reaches GitHub.
"""

from common.tasks      import Lister, ManifestWriter, TaskLoader
from functools         import partial
from json              import dumps, loads
from pathlib           import Path
from pydantic          import ValidationError
from pytest            import Config, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from task_io           import GhCall
from types             import ModuleType

from tidemark.repo.tree import Tree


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
        "[dependabot]\nvulnerability-alerts = true\n\n"
        '[environments.earthdata]\nbranches = ["main"]\n'
        "deployment_branch_policy = "
        "{ custom_branch_policies = true, protected_branches = false }\n\n"
        '[pages]\nbuild_type = "workflow"\n\n'
        "[repository]\nhas_wiki = false\n\n"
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
    `POST`, each with the body its file declares, key for key.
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
    rulesets.Rulesets(declared={"main.json": main, "tags.json": tags}).apply()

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
    the domain as its homepage, the topics, each Dependabot endpoint as a
    `PUT` where it is on and a `DELETE` where it is off, and the Actions and
    workflow token bodies, then updates the Pages site with its whole body
    and the domain where the probe of it succeeds and creates it from its
    build type alone where the probe fails, and last sends each environment
    its policy and each branch the environment does not list yet.
    """
    repository = GhCall.repository
    earthdata  = "environments/earthdata"
    policies   = f"{earthdata}/deployment-branch-policies"
    listing    = GhCall.listing(policies).argv
    probing    = ["gh", "api", f"{repository}/pages"]
    commands   = [
        ["gh", "api", repository, "--method", "PATCH", "--input", "-"],
        ["gh", "api", f"{repository}/topics", "--method", "PUT", "--input", "-"],
        ["gh", "api", f"{repository}/automated-security-fixes", "--method", "DELETE"],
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
        ["gh", "api", f"{repository}/pages", "--method", method, "--input", "-"],
        ["gh", "api", f"{repository}/{earthdata}", "--method", "PUT", "--input", "-"],
        listing,
        ["gh", "api", f"{repository}/{policies}", "--method", "POST", "--input", "-"]
    ]
    sent = {}
    for command in commands:
        fp.register(
            command,
            returncode     = found if command == probing else 0,
            stdin_callable = partial(sent.__setitem__, command[2]),
            stdout = dumps([{"branch_policies": []}]) if command == listing else ""
        )

    rulesets.Settings(
        actions    = {"enabled": True},
        dependabot = {"automated-security-fixes": False, "vulnerability-alerts": True},
        domain     = "tidemark.fyi",
        environments = {
            "earthdata": rulesets.Environment(
                branches                 = ["main"],
                deployment_branch_policy = {
                    "custom_branch_policies" : True,
                    "protected_branches"     : False
                }
            )
        },
        pages      = {"build_type": "workflow", "https_enforced": True},
        repository = {"has_wiki": False},
        topics     = ["tides", "swot"],
        workflow   = {"default_workflow_permissions": "read"}
    ).apply()

    assert list(fp.calls) == commands
    assert {path: loads(body) for path, body in sent.items()} == {
        f"{repository}/pages"               : site,
        f"{repository}/actions/permissions" : {"enabled": True},

        f"{repository}/actions/permissions/workflow": {
            "default_workflow_permissions": "read"
        },

        f"{repository}/topics": {"names": ["tides", "swot"]},

        f"{repository}/{earthdata}": {
            "deployment_branch_policy": {
                "custom_branch_policies" : True,
                "protected_branches"     : False
            }
        },

        f"{repository}/{policies}" : {"name": "main", "type": "branch"},
        repository                 : {"has_wiki": False, "homepage": "tidemark.fyi"}
    }


@mark.parametrize(
    "listed_branches, created",
    [
        param([], ["main"], id="a branch it lacks"),
        param(["main"], [], id="a branch it lists")
    ]
)
def test_an_environment_takes_its_policy_and_each_branch_it_lacks(
    created         : list[str],
    fp              : FakeProcess,
    listed          : Lister,
    listed_branches : list[str],
    rulesets        : ModuleType
):
    """
    Asserts that an environment is created or updated through one `PUT`
    carrying its deployment branch policy, and that each branch the policy
    names that the environment does not list yet is added through a `POST`,
    so a second run adds nothing.
    """
    path = f"{GhCall.repository}/environments/earthdata"
    sent = []
    fp.register(
        ["gh", "api", path, "--method", "PUT", "--input", "-"],
        stdin_callable = sent.append
    )
    listed(
        "environments/earthdata/deployment-branch-policies",
        {
            "branch_policies" : [{"name": branch} for branch in listed_branches],
            "total_count"     : len(listed_branches)
        }
    )
    fp.register(
        [
            "gh", "api",
            f"{path}/deployment-branch-policies",
            "--method", "POST", "--input", "-"
        ],
        stdin_callable = sent.append
    )

    rulesets.Environment(
        branches                 = ["main"],
        deployment_branch_policy = {
            "custom_branch_policies" : True,
            "protected_branches"     : False
        }
    ).apply("earthdata")

    assert [loads(body) for body in sent] == [
        {
            "deployment_branch_policy": {
                "custom_branch_policies" : True,
                "protected_branches"     : False
            }
        },
        *({"name": branch, "type": "branch"} for branch in created)
    ]


def test_read_holds_each_ruleset_as_its_file_writes_it(
    monkeypatch : MonkeyPatch,
    rulesets    : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that the task reads each ruleset under `.github/rulesets/` as
    its file writes it, keyed by that file.
    """
    monkeypatch.chdir(tmp_path)
    Path(".github/rulesets").mkdir(parents=True)
    Path(".github/rulesets/tags.json").write_text('{"name": "tags"}', encoding="utf-8")

    assert rulesets.Rulesets.read(Tree()).declared == {
        Path(".github/rulesets/tags.json"): {"name": "tags"}
    }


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
        "domain"       : "tidemark.fyi",
        "actions"      : {"enabled": True},
        "dependabot"   : {"vulnerability-alerts": True},
        "environments" : {
            "earthdata": {
                "branches"                 : ["main"],
                "deployment_branch_policy" : {
                    "custom_branch_policies" : True,
                    "protected_branches"     : False
                }
            }
        },
        "pages"        : {"build_type": "workflow"},
        "repository"   : {"has_wiki": False},
        "topics"       : ["tides", "swot"],
        "workflow"     : {"default_workflow_permissions": "read"}
    }


def test_read_refuses_a_table_the_settings_do_not_declare(
    rulesets : ModuleType,
    written  : Path
):
    """
    Asserts that a table `Settings` does not declare, such as a misspelled
    one, fails the read rather than being dropped unsent.
    """
    with written.open("a", encoding="utf-8") as file:
        file.write("\n[dependabots]\nvulnerability-alerts = true\n")

    with raises(ValidationError, match="dependabots"):
        rulesets.Settings.read(Tree())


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
