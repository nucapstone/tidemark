"""
Pins that `Tree` opens each file once, so every check reading a file sees
the same text however many checks read it.
"""

from pathlib import Path
from pytest  import MonkeyPatch

from tidemark.repo.tree import Tree


def test_a_file_is_read_and_parsed_once(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts a second read of a file edited after the first returns the text
    and the document the first read found.
    """
    monkeypatch.chdir(tmp_path)
    path = Path("one.yml")
    path.write_text("key: first\n", encoding="utf-8")
    tree = Tree()
    tree.parsed(path)

    path.write_text("key: second\n", encoding="utf-8")

    assert tree.read("one.yml") == "key: first\n"
    assert tree.parsed("one.yml") == {"key": "first"}
