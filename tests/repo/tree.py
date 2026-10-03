"""
Pins that `Tree` opens each file once, so every check reading a file sees
the same text however many checks read it, and that it lists the scripts the
mise config puts on the path.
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


def test_the_homepage_is_the_address_the_manifest_declares(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the homepage is the `Homepage` address under
    `[project.urls]` in the working directory's `pyproject.toml`.
    """
    monkeypatch.chdir(tmp_path)
    Path("pyproject.toml").write_text(
        '[project.urls]\nHomepage = "https://example.test/"\n',
        encoding = "utf-8"
    )

    assert Tree().homepage == "https://example.test/"


def test_the_scripts_are_the_directory_the_mise_config_puts_on_the_path(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts `scripts` lists every file a shell can run in the directory
    `_.path` names in the `[env]` block of `.mise/config.toml`, in name
    order, leaving out a `.DS_Store` and a folder beside them.
    """
    monkeypatch.chdir(tmp_path)
    Path(".mise").mkdir()
    Path(".mise/config.toml").write_text('[env]\n_.path = "bin"\n', encoding="utf-8")
    Path("bin").mkdir()
    for name in ("second", "first"):
        (Path("bin") / name).touch(mode=0o755)
    (Path("bin") / ".DS_Store").write_bytes(b"\x00\xff")
    (Path("bin") / "folder").mkdir()

    assert Tree().scripts == [Path("bin/first"), Path("bin/second")]
