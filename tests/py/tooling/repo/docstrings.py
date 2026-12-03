"""
Pins that the docstring check compares the names in each `Args` section with
its function's signature, reads a name with or without padding before its
colon, and passes every mismatch on as a warning.
"""

from common.tasks import TreeWriter
from pathlib      import Path
from pytest       import mark, param
from textwrap     import indent

from tidemark.tooling.repo.docstrings import DocstringCheck


def documented(signature: str, *section: str, title: str = "Args") -> str:
    """
    Writes a function taking `signature` whose docstring holds each of
    `section` under `title`.
    """
    return (
        f'def f({signature}):\n    """\n    Sums.\n\n    {title}:\n'
        + "".join(f"        {line}\n" for line in section)
        + '    """\n'
    )


@mark.parametrize(
    ("source", "messages"),
    [
        param(documented("a, bc", "a  : One.", "bc : Two."), [], id="padded-names"),
        param('def f(a):\n    """\n    Sums.\n    """\n', [], id="no-section"),
        param("def f(a):\n    pass\n", [], id="no-docstring"),
        param(
            f"class C:\n{indent(documented('self, a', 'a : One.'), '    ')}",
            [],
            id = "method-opening-on-self"
        ),
        param(
            documented("a, /, b", "a : One.", "b : Two."),
            [],
            id = "positional-only-marker"
        ),
        param(
            f"class C:\n{indent(documented('cls, a', 'a : One.'), '    ')}",
            [],
            id = "method-opening-on-cls"
        ),
        param(
            documented("a, *rest, **named", "a : 1.", "*rest : 2.", "**named : 3."),
            [],
            id = "starred-names"
        ),
        param(documented("a, *_", "a : One."), [], id="unread-rest-left-out"),
        param(documented("a, *_", "a : 1.", "*_ : 2."), [], id="unread-rest-listed"),
        param(
            documented("a", "b : One.", title="Attributes"),
            [],
            id = "another-section-naming-a-name"
        ),
        param(
            documented("a", "a : One.", "b : Two."),
            ["`Args` lists `b`, which `f` does not take"],
            id = "listed-and-not-taken"
        ),
        param(
            documented("a, b", "a : One."),
            ["`Args` leaves out `b`, which `f` takes"],
            id = "taken-and-left-out"
        ),
        param(
            documented("a, *, b", "c : One.").replace("def", "async def"),
            [
                "`Args` lists `c`, which `f` does not take",
                "`Args` leaves out `a`, which `f` takes",
                "`Args` leaves out `b`, which `f` takes"
            ],
            id = "asynchronous-with-a-keyword-parameter"
        ),
        param(
            documented("a", "no colon"),
            ["The docstring of `f` cannot be read: Expected a colon in 'no colon'."],
            id = "unreadable-section"
        )
    ]
)
def test_the_check_warns_of_each_mismatch(
    messages : list[str],
    source   : str,
    tree     : TreeWriter
):
    """
    Asserts the sentence for each name only one side holds at the file and
    the line of the function, each at the level the audit passes on without
    failing.
    """
    tree("src/module.py", source)

    found = list(DocstringCheck().scan())

    assert (
        [finding.message for finding in found],
        {(finding.file, finding.level, finding.line) for finding in found}
    ) == (
        messages,
        {(Path("src/module.py"), "warning", 1)} if messages else set()
    )


def test_the_check_reads_each_folder_holding_source(tree: TreeWriter):
    """
    Asserts that the check reads the hooks, the tasks, the package, and the
    tests, and no Python file anywhere else.
    """
    for folder in (
        ".claude/hooks", ".mise/tasks/repo", "src/tidemark", "tests", "docs"
    ):
        tree(f"{folder}/module.py", documented("", "a : One."))

    assert [str(finding.file) for finding in DocstringCheck().scan()] == [
        ".claude/hooks/module.py", ".mise/tasks/repo/module.py",
        "src/tidemark/module.py", "tests/module.py"
    ]
