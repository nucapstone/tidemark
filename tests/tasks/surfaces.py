"""
Pins which surfaces the surfaces task reports as touched, since a surface it
wrongly reports untouched skips that surface's rows on a pull request.
"""

from collections.abc   import Callable
from pytest            import MonkeyPatch, fixture, mark, param
from pytest_subprocess import FakeProcess
from tomllib           import loads as from_toml
from types             import ModuleType

SURFACES = {
    "package" : [".mise/tasks/**", "src/**", "tests/**", "uv.lock"],
    "site"    : [".mise/tasks/site/**", "docs/**"]
}


@fixture
def surfaces(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the surfaces task script.
    """
    return load_task(".mise/tasks/gha/surfaces.py")


@mark.parametrize(
    "files, package, site",
    [
        param(["docs/pages/sources/stations.md"], False, True, id="a-page-alone"),
        param(
            ["src/tidemark/cli/login.py", "tests/cli/login.py"],
            True,
            False,
            id = "code"
        ),
        param([".mise/tasks/site/build"], True, True, id="a-file-both-read"),
        param(
            ["docs/pages/index.md", "pyproject.toml"],
            True,
            True,
            id = "a-file-no-surface-claims"
        ),
        param([".github/workflows/ci.yml"], True, True, id="the-workflow-itself"),
        param([], False, False, id="nothing-changed")
    ]
)
def test_a_surface_is_touched_by_its_own_files_and_by_unclaimed_ones(
    files    : list[str],
    package  : bool,
    site     : bool,
    surfaces : ModuleType
):
    """
    Asserts a surface is touched when a changed file matches one of its
    patterns, and that a file no surface claims touches every surface, so an
    undeclared path runs everything rather than nothing.
    """
    assert surfaces.touched(files, SURFACES) == {"package": package, "site": site}


def test_changed_asks_github_for_every_page_of_the_listing(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    surfaces    : ModuleType
):
    """
    Asserts the changed files are read from GitHub's paginated listing of
    the pull request, one name per line.
    """
    monkeypatch.setenv("GITHUB_REPOSITORY", "nucapstone/tidemark")
    fp.register(
        ["gh", "api", fp.any()],
        stdout = "docs/pages/index.md\nsrc/tidemark/cli/login.py\n"
    )

    assert surfaces.changed("42") == [
        "docs/pages/index.md", "src/tidemark/cli/login.py"
    ]
    assert list(fp.calls) == [
        [
            "gh", "api", "--jq",
            ".[].filename", "--paginate", "repos/nucapstone/tidemark/pulls/42/files"
        ]
    ]


def test_the_registry_claims_every_directory_a_row_reads(surfaces: ModuleType):
    """
    Asserts the shipped registry sends a site task, a page, and the palette
    to the site's rows, and source and tests to the package's, which is the
    mapping the workflow's skips rest on.
    """
    with open(".github/surfaces.toml", encoding="utf-8") as registry:
        declared = from_toml(registry.read())["surfaces"]

    assert surfaces.touched([".mise/tasks/site/build"], declared) == {
        "package" : True,
        "site"    : True
    }
    assert surfaces.touched(["docs/pages/reference/records.md"], declared) == {
        "package" : False,
        "site"    : True
    }
    assert surfaces.touched(["tests/gauges/schemas.py"], declared) == {
        "package" : True,
        "site"    : False
    }
