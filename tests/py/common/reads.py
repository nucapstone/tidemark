"""
Holds `passed_modules`, which reads the modules a `pytest -rA` summary lists
as passing, and `SUITE`, the scratch suite of a reader, a lister, a module
starting a process that declares what the process reads and lists, and a
bystander, beside the files they read, over which the tests of `py:affected`
and of `tidemark.tooling.repo.reads` change one file and read back which
modules reran.
"""

from collections.abc import Iterable

SUITE = {
    "data/a.txt"              : "a\n",
    "data/c.toml"             : "c = 1\n",
    "listed/one.txt"          : "one\n",
    "tests/test_bystander.py" : "def test_nothing(): ...\n",
    "tests/test_lister.py"    : (
        "from pathlib import Path\n\n\ndef test_listed():\n"
        "    assert sorted(Path('data').iterdir())\n"
    ),
    "tests/test_reader.py": (
        "from pathlib import Path\n\n\ndef test_read():\n"
        "    assert Path('data/a.txt').read_text()\n"
    ),
    "tests/test_spawner.py": (
        "from pytest import mark\nfrom subprocess import run\n\n"
        "pytestmark = mark.reads('data/*.toml', lists=['listed'])\n\n\n"
        "def test_spawned():\n    run(['true'], check=True)\n"
    )
}


def passed_modules(lines: Iterable[str]) -> set[str]:
    """
    Reads the test modules a `pytest -rA` summary in `lines` lists as
    passing.
    """
    return {
        line.split()[1].partition("::")[0]
        for line in lines
        if line.startswith("PASSED ")
    }
