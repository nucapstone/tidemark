"""
Defines the isolation the root conftest registers as a plugin, meaning
`Withheld`, the shell variables the suite clears, and the collection
hook that lets a test open a network connection only when it carries the
`network` mark.
"""

from pydantic import BaseModel
from pytest   import Item, mark


class Withheld(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The shell variables `withhold` clears for the whole run and again before
    every test, any of which would let the machine running the suite change
    a result, grouped by what the variables in each group hold.
    """

    console: tuple[str, ...] = (
        "CLICOLOR", "COLORTERM", "FORCE_COLOR", "LINES",
        "NO_COLOR", "TTY_COMPATIBLE", "TTY_INTERACTIVE"
    )
    """
    The variables that set whether a console prints color and how many
    colors it uses, how tall it lays out what it prints, and
    whether it treats its stream as an interactive terminal.
    """

    directories: tuple[str, ...] = (
        "HAMILTON_CACHE_DIR", "MISE_DATA_DIR", "XDG_CONFIG_HOME",
        "XDG_DATA_HOME", "XDG_STATE_HOME"
    )
    """
    The variables naming the directories where a tool keeps its
    configuration, data, and state, which the XDG convention defines, the
    directory `Graph.destination` locates the analysis graph's cache in, and
    the directory where mise keeps the tools its shims run.
    """

    github: tuple[str, ...] = (
        "GH_CONFIG_DIR", "GH_ENTERPRISE_TOKEN", "GH_HOST", "GH_REPO",
        "GH_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "GITHUB_TOKEN"
    )
    """
    The variables naming a GitHub token `gh` sends, the host and the
    repository it reaches, and the directory it reads its own login from,
    so a `gh` a test starts holds no login and reaches no repository.
    """

    login: tuple[str, ...] = (
        "API_USGS_PAT", "EARTHDATA_PASSWORD", "EARTHDATA_TOKEN",
        "EARTHDATA_USERNAME", "NETRC"
    )
    """
    The variables holding a NASA Earthdata login or a USGS key, and `NETRC`,
    which names the file every login reads a saved login from.
    """

    offline: tuple[str, ...] = ("MISE_OFFLINE", "UV_OFFLINE")
    """
    The variables that keep mise and uv from reaching the network, which a
    command a test starts inherits.
    """

    prompts: tuple[str, ...] = ("CI", "MISE_YES")
    """
    The variables that answer yes to every confirmation prompt mise raises
    before a task, meaning `MISE_YES`, which `jdx/mise-action` sets on the
    runner, and `CI`, which every GitHub Actions runner sets and mise reads
    the same way.
    """

    workflow: tuple[str, ...] = (
        "COMMIT", "GITHUB_ACTIONS", "GITHUB_HEAD_REF",
        "GITHUB_OUTPUT", "GITHUB_STEP_SUMMARY"
    )
    """
    The variables a GitHub Actions workflow run carries, meaning the
    `COMMIT` a workflow here sets in its own `env` to name the commit it
    reports on, and the ones the runner sets to tell a lint task it runs on
    a runner, to name the branch a pull request merges from, and to name the
    files it collects a workflow step's outputs and the workflow run's
    summary page from.
    """

    @property
    def names(self) -> list[str]:
        """
        Lists every variable the groups hold.
        """
        return [*held for _, held in self]


def pytest_collection_modifyitems(items: list[Item]):
    """
    Adds pytest-socket's `enable_socket` mark to every test carrying the
    `network` mark. The `--disable-socket` option in `addopts` blocks every
    test from opening a connection, and a test carrying `enable_socket` can
    reach a live service again.
    """
    for item in items:
        if item.get_closest_marker("network"):
            item.add_marker(mark.enable_socket)
