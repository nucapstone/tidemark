"""
Holds `DocstringCheck`, which compares the names in the `Args` section of
each function's docstring with its signature, for the `repo:audit` task.
"""

from ast              import AsyncFunctionDef, FunctionDef, get_docstring, parse, walk
from collections.abc  import Iterator
from docstring_parser import ParseError
from docstring_parser.google import GoogleParser, Section, SectionType

from tidemark.tooling.repo.checks  import Check
from tidemark.tooling.repo.schemas import Finding


class DocstringCheck(Check):
    """
    Passes on as a warning each name that a function's `Args` section lists
    and its signature leaves out, each parameter its signature takes and a
    section listing others leaves out, and each section that cannot be read,
    taking the names out of the padded layout `mise format` writes.
    """

    @staticmethod
    def compared(function: AsyncFunctionDef | FunctionDef) -> list[str]:
        """
        Compares the docstring of `function` with its signature, where the
        `self` or the `cls` a method opens on and a parameter whose name
        opens on an underscore may go unlisted.

        Returns:
            A sentence for each mismatch, and none for a docstring with no
            `Args` section.
        """
        name = function.name

        try:
            listed = [
                param.arg_name.strip().lstrip("*")
                for param in GoogleParser(
                    [Section("Args", "param", SectionType.MULTIPLE)]
                ).parse(get_docstring(function)).params
            ]
        except ParseError as error:
            return [f"The docstring of `{name}` cannot be read: {error}"]

        spec  = function.args
        taken = [
            each.arg
            for each in (
                *spec.posonlyargs,
                *spec.args,
                spec.vararg,
                *spec.kwonlyargs,
                spec.kwarg
            )
            if each
        ]

        return [
            *(
                f"`Args` lists `{each}`, which `{name}` does not take"
                for each in listed if each not in taken
            ),
            *(
                f"`Args` leaves out `{each}`, which `{name}` takes"
                for each in taken
                if listed
                and each not in {*listed, "cls", "self"}
                and not each.startswith("_")
            )
        ]

    def scan(self) -> Iterator[Finding]:
        """
        Reads each Python source file for each function whose docstring and
        signature differ.
        """
        yield from (
            Finding(
                file    = file,
                level   = "warning",
                line    = node.lineno,
                message = message
            )
            for file in self.tree.sources
            for node in walk(parse(self.tree.read(file)))
            if isinstance(node, AsyncFunctionDef | FunctionDef)
            for message in self.compared(node)
        )
