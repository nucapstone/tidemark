"""
Pins that `Tree` opens each file once, so every check reading a file sees
the same text however many checks read it, that it reads the homepage, its
domain, and the keywords out of the manifest, and that it lists the scripts
the mise config puts on the path and the tools a task pins for itself.
"""

from common.tasks import ManifestWriter, TreeWriter
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param

from tidemark.repo.schemas import ToolPin
from tidemark.repo.tree    import Tree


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


@mark.parametrize(
    "name, value",
    [
        param("domain", "example.test", id="the domain, without its scheme or path"),
        param("homepage", "https://example.test/tidemark/", id="the homepage"),
        param("keywords", ["tides", "swot"], id="the keywords, in order")
    ]
)
def test_a_manifest_fact_reads_as_the_manifest_declares_it(
    manifest : ManifestWriter,
    name     : str,
    value    : object
):
    """
    Asserts that each fact `Tree` reads out of the working directory's
    `pyproject.toml` comes out as the manifest declares it, with the domain
    taken from the `Homepage` address under `[project.urls]`.
    """
    manifest(
        '[project]\nkeywords = ["tides", "swot"]\n\n'
        '[project.urls]\nHomepage = "https://example.test/tidemark/"\n'
    )

    assert getattr(Tree(), name) == value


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


def test_the_standalone_scripts_are_the_tasks_declaring_their_own_dependencies(
    tree: TreeWriter
):
    """
    Asserts `standalone` reads the inline metadata of each task under
    `.mise/tasks/` carrying a `script` block, stripped of its comment marks,
    leaving out a task carrying no block and one whose block is of another
    type.
    """
    tree(
        ".mise/tasks/gha/summarize.py",
        "#!/usr/bin/env -S uv run --exact --locked --script\n"
        "# /// script\n"
        '# dependencies    = ["minijinja==2.24.0"]\n'
        "#\n"
        '# requires-python = ">=3.14"\n'
        "# ///\n"
        '"""\nSummarizes.\n"""\n'
    )
    tree(".mise/tasks/gha/other.py", "# /// other\n# key = 1\n# ///\n")
    tree(".mise/tasks/gha/plain.py", '"""\nPlain.\n"""\n')

    assert Tree().standalone == {
        Path(".mise/tasks/gha/summarize.py"): {
            "requires-python" : ">=3.14",
            "dependencies"    : ["minijinja==2.24.0"]
        }
    }


def test_the_task_tools_are_each_tool_a_task_pins_for_itself(tree: TreeWriter):
    """
    Asserts that `Tree` reads each tool a task's own `tools` table pins
    under its name, and leaves out a task pinning none.
    """
    tree(
        ".mise/config.toml",
        '[tasks."drafts:lint"]\nrun = "true"\n\n[tasks."shipyard:serve".tools]\n'
        'podman = { lazy = true, os = ["macos/arm64"], version = "6.1.4" }\n'
    )

    assert Tree().task_tools == {
        "podman": ToolPin(os=("macos/arm64",), version="6.1.4")
    }
