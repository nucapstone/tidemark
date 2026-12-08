"""
Pins how the package lays its files out, with each subpackage inside a group
that `tests/` mirrors, its modules at its top, and every other file in a
folder named for its kind, that `tests/` holds no module at its top but
`conftest.py`, and that the suite loads that conftest once.
"""

from collections  import Counter
from common.hooks import ROOT
from pathlib      import Path
from pytest       import Config, fixture
from sys          import modules

TESTS = ROOT / "tests/py"


@fixture(scope="module")
def held(pytestconfig: Config) -> list[Path]:
    """
    Lists each file below the package, relative to it, leaving out what an
    interpreter caches.
    """
    package = pytestconfig.rootpath / "src" / "tidemark"

    return [
        path.relative_to(package)
        for path in package.rglob("*")
        if path.is_file() and "__pycache__" not in path.parts
    ]


def test_a_subpackage_keeps_each_kind_of_file_in_a_folder_of_its_own(held: list[Path]):
    """
    Asserts that every file other than a module sits in a folder named for
    its kind, and that no such folder holds a module.
    """
    assert [
        path for path in held
        if (path.suffix == ".py") != {
            "drawings", "fonts", "licenses", "manifests", "styles", "tables"
        }.isdisjoint(path.parts)
    ] == []


def test_each_table_and_manifest_keeps_a_name_of_its_own(held: list[Path]):
    """
    Asserts that no two tables or manifests share a name, since `Shipped`
    finds such a file by its name alone.
    """
    assert [
        name
        for name, count in Counter(
            path.name for path in held if path.parent.name in {"manifests", "tables"}
        ).items()
        if count > 1
    ] == []


def test_every_file_sits_in_a_subpackage_of_a_group(held: list[Path]):
    """
    Asserts that no file sits at the package's root or directly in a group.
    """
    assert [path for path in held if len(path.parts) < 3] == []


def test_the_suite_loads_its_conftest_once():
    """
    Asserts that `tests/py/conftest.py` is loaded only as the
    `tests.py.conftest` module pytest registers, since importing it as
    `conftest` under `--import-mode=importlib` would load the file a second
    time.
    """
    assert "conftest" not in modules


def test_the_tests_mirror_each_group_and_subpackage(held: list[Path]):
    """
    Asserts that each subpackage holding a module has a folder of the same
    place under `tests/`.
    """
    assert [
        subpackage
        for subpackage in {Path(*path.parts[:2]) for path in held}
        if not (TESTS / subpackage).is_dir()
    ] == []


def test_the_top_of_the_tests_holds_conftest_alone():
    """
    Asserts that `conftest.py` is the one module at the top of `tests/py/`,
    so a test checking the whole project sits in `tests/py/project/`.
    """
    assert [path.name for path in TESTS.glob("*.py")] == ["conftest.py"]
