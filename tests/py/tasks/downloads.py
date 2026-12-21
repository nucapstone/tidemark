"""
Checks the browser pin and each checkout's cache settings.
"""

from common.repo import MISE, ROOT
from json        import loads
from os          import environ
from pathlib     import Path
from pytest      import mark
from shutil      import copy
from subprocess  import check_output

from tidemark.tooling.repo.tree import Tree

ACTION = ".github/actions/provision/action.yml"
SITE   = ".github/workflows/site.yml"

pytestmark = mark.reads(".mise/mise.lock", ".mise/config.toml", ACTION, SITE)


def test_browser_provisioning():
    """
    Only the verified shell reaches the site's browser checks.
    """
    assert MISE["tools"]["agent-browser"] == "0.45.1"
    tree   = Tree()
    action = tree.parsed(ACTION)
    unpack = next(
        step["run"] for step in action["runs"]["steps"] if step.get("id") == "unpack"
    )
    assert unpack.index("sha256sum --check") < unpack.index("unzip -q")
    assert unpack.index("unzip -q") < unpack.index("chrome=$RUNNER_TEMP")
    assert action["outputs"]["chrome"]["value"] == "${{ steps.unpack.outputs.chrome }}"

    steps  = tree.jobs[Path(SITE)]["built"].steps
    env    = next(step["env"] for step in steps if "COMMAND" in step.get("env", {}))
    chrome = env["AGENT_BROWSER_EXECUTABLE_PATH"]
    assert chrome == "${{ steps.provision.outputs.chrome }}"


def test_node_cache_is_local_to_each_checkout(tmp_path: Path):
    """
    Bun and uv share downloads. Each checkout has its own Node cache.
    """
    overrides = {
        "BUN_INSTALL_CACHE_DIR", "UV_CACHE_DIR",
        "UV_LINK_MODE", "UV_PROJECT_ENVIRONMENT"
    }
    assert overrides.isdisjoint(MISE["env"])
    for name in ("clone", "another tree"):
        checkout = tmp_path / name
        (checkout / ".mise").mkdir(parents=True)
        for file in ("config.toml", "mise.lock"):
            copy(ROOT / ".mise" / file, checkout / ".mise")
        settings = loads(
            check_output(
                ["mise", "env", "--json"],
                cwd = checkout,
                env = {**environ, "MISE_TRUSTED_CONFIG_PATHS": str(checkout)}
            )
        )
        assert Path(settings["NODE_COMPILE_CACHE"]) == checkout / ".cache/node"
