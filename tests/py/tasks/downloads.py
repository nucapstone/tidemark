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

pytestmark = mark.reads(".mise/mise.lock", ".mise/config.toml", ".github/actions/provision/action.yml")


def test_browser_provisioning():
    """
    The workflow checks the archive before extracting and selecting the shell.
    """
    assert MISE["tools"]["agent-browser"] == "0.45.1"
    action = (ROOT / ".github/actions/provision/action.yml").read_text()
    assert action.index("sha256sum --check") < action.index("unzip -q") < action.index("AGENT_BROWSER_EXECUTABLE_PATH")


def test_node_cache_is_local_to_each_checkout(tmp_path: Path):
    """
    Bun and uv share their default downloads, while Node caches each checkout separately.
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
