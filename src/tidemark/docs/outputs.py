"""
Holds the kinds of file `docs:render` writes, each naming where the file on
disk has drifted from what it renders:

- `Region`, the part of a page between a pair of HTML comments
- `Document`, a file written whole
- `Footnotes`, the footnote definitions of a Markdown file
- `Layout`, a JSON file written by hand

`Table` beside them writes every table the task renders.
"""

from abc             import abstractmethod
from collections.abc import Callable, Iterable
from difflib         import unified_diff
from json            import dumps as to_json
from pathlib         import Path
from pydantic        import BaseModel
from subprocess      import CalledProcessError, check_output, run
from sysconfig       import get_path
from typing          import Self

from tidemark.citations.pages   import Page
from tidemark.citations.schemas import Bibliography
from tidemark.repo.schemas      import Finding


class Output(BaseModel, extra="forbid", frozen=True):
    """
    One file the task writes, named for what it holds, where each kind below
    declares in `spliced` what it writes in place of the file's own text.
    """

    name : str
    page : Path

    @property
    def committed(self) -> str:
        """
        Reads the page as it stands on disk, or nothing where no file sits
        there, as for a document the task has yet to write or a tracked file
        removed from the working tree.
        """
        return self.page.read_text(encoding="utf-8") if self.page.exists() else ""

    @property
    def drift(self) -> list[str]:
        """
        Compares the page with its freshly rendered form.

        Returns:
            The lines by which the two differ, as a unified diff with no
            context, and an empty list where they agree.
        """
        committed = self.committed
        return list(
            unified_diff(
                committed.split("\n"),
                self.spliced(committed).split("\n"),
                "committed",
                "rendered",
                lineterm = "",
                n        = 0
            )
        )

    @property
    def findings(self) -> list[Finding]:
        """
        Names this file as drifted from the declaration it is rendered from.
        """
        return [
            self.flagged(
                f"the {self.name} region has drifted from the declaration it is "
                "rendered from"
            )
        ]

    def flagged(self, problem: str, line: int | None = None) -> Finding:
        """
        Builds the finding that reports `problem` on this page, at `line`
        where one is given, with a message that closes by naming the task
        that writes the page back.
        """
        return Finding(
            file    = self.page,
            line    = line,
            message = f"{problem}, so run `mise run docs:render`"
        )

    @staticmethod
    def listed(pattern: str) -> list[Path]:
        """
        Lists every file git tracks whose path matches `pattern`.
        """
        return [
            Path(page)
            for page in check_output(
                ["git", "ls-files", pattern],
                encoding = "utf-8"
            ).splitlines()
        ]

    @abstractmethod
    def spliced(self, text: str) -> str:
        """
        Renders `text` in the form the task writes the file in.
        """

    def write(self) -> bool:
        """
        Rewrites the page where it has drifted.

        Returns:
            Whether it did.
        """
        committed = self.committed
        rendered  = self.spliced(committed)
        if drifted := rendered != committed:
            self.page.write_text(rendered, encoding="utf-8")
        return drifted


class Table(BaseModel, extra="forbid", frozen=True):
    """
    A Markdown table with bold header cells, the form every table under
    `docs/` takes, built from one list of cells per row.
    """

    headers : list[str]
    rows    : list[list[str]]

    def __str__(self) -> str:
        """
        Writes the table as Markdown, its header row ruled off from the rows
        beneath it.
        """
        lines = [[f"**{header}**" for header in self.headers], *self.rows]
        ruled = [f"| {' | '.join(line)} |" for line in lines]
        return "\n".join([ruled[0], "|" + "---|" * len(self.headers), *ruled[1:]])

    @staticmethod
    def cell(text: str) -> str:
        """
        Writes a description as one table cell holds it, on a single line
        and without the closing period a docstring carries.
        """
        return " ".join(text.split()).removesuffix(".")


class Footnotes(Output):
    """
    The footnote definitions of one tracked Markdown file, each written from
    the study's entry in `bibliography` in the order the file first cites
    it, with the rest of the file as it stands.
    """

    bibliography: Bibliography

    @property
    def findings(self) -> list[Finding]:
        """
        Names each place the file differs from what `Page.cited` writes:

        - Each definition that differs from its entry, is missing, or is out
          of place, at the line `Page.drifted` reports for it
        - Each change to the blank lines around the definitions alone
        - The file as a whole, where the only drift is its closing newline
        """
        return [
            self.flagged(mismatch.problem, line=mismatch.line)
            for mismatch in Page(text=self.committed).drifted(self.bibliography)
        ] or super().findings

    def spliced(self, text: str) -> str:
        """
        Rewrites the definition of each study `text` cites from its entry in
        the bibliography. Where a key names no entry, the error `Page.cited`
        raises gains a note naming this file.
        """
        try:
            return Page(text=text).cited(self.bibliography)
        except ValueError as error:
            error.add_note(f"in {self.page}")
            raise

    @classmethod
    def tracked(cls, bibliography: Bibliography) -> list[Self]:
        """
        Builds one for every Markdown file git tracks, each held to
        `bibliography`, so a page added under any directory joins with no
        edit here.
        """
        return [
            cls(bibliography=bibliography, name="footnotes", page=page)
            for page in Output.listed("*.md")
        ]


class Layout(Output):
    """
    One JSON file written by hand, which the task lays out as
    `Document.laid` does, starting from the line breaks its author chose.
    """

    @property
    def findings(self) -> list[Finding]:
        """
        Names this file as laid out otherwise than Prose lays out the same
        text read as a Python literal.
        """
        return [self.flagged(
            "the file is not laid out the way Prose lays out a literal"
        )]

    def spliced(self, text: str) -> str:
        """
        Lays out `text` afresh, leaving a file removed from the working tree
        empty. Where Prose cannot read it as a literal, as it cannot a file
        carrying comments, the error gains a note naming this file and what
        Prose reported.
        """
        if not text:
            return text
        try:
            return Document.laid(text)
        except CalledProcessError as error:
            error.add_note(f"in {self.page}: {error.stderr.strip()}")
            raise

    @classmethod
    def tracked(cls, rendered: Iterable[Output]) -> list[Self]:
        """
        Builds one for every JSON file git tracks that none of `rendered`
        writes from a declaration, so a file added under any directory joins
        with no edit here.
        """
        written = {output.page for output in rendered}
        return [
            cls(name="layout", page=page)
            for page in Output.listed("*.json")
            if page not in written
        ]


class Region(Output):
    """
    One generated region of a page, bracketed by a pair of HTML comments
    named for it.
    """

    rendered: Callable[[], str]

    @property
    def closes(self) -> str:
        """
        Writes the comment that ends the region, which carries a leading
        slash the way a closing HTML tag does.
        """
        return self.marker(self.name, closing=True)

    @property
    def opens(self) -> str:
        """
        Writes the comment that begins the region.
        """
        return self.marker(self.name)

    @classmethod
    def each(
        cls,
        page     : Path,
        prefix   : str,
        rendered : dict[str, Callable[[], str]]
    ) -> list[Self]:
        """
        Builds one region of `page` per entry of `rendered`, each named for
        its key after `prefix` and rendered by its value.
        """
        return [
            cls(name=f"{prefix}{name}", page=page, rendered=render)
            for name, render in rendered.items()
        ]

    @staticmethod
    def marker(name: str, closing: bool = False) -> str:
        """
        Writes the comment bracketing a region named `name`, which is the
        one place a marker's shape is written.

        Args:
            name    : The region the marker brackets.
            closing : Whether to write the marker that ends the region,
                      which carries a leading slash the way a closing HTML
                      tag does.
        """
        return f"<!-- {'/' if closing else ''}tidemark-{name} -->"

    @staticmethod
    def named(page: Path, prefix: str) -> list[str]:
        """
        Reads the name of every region whose markers `page` carries and
        whose name opens with `prefix`.

        Args:
            page   : The page whose markers are read.
            prefix : What each region's name opens with.

        Returns:
            What follows `prefix` in each of those names, in alphabetical
            order.
        """
        opening, closing = Region.marker(prefix).split(prefix)
        return sorted(
            {
                name
                for rest in page.read_text(encoding="utf-8").split(
                    f"{opening}{prefix}"
                )[1:]
                if (name := rest.partition(closing)[0]).isalnum()
            }
        )

    def spliced(self, text: str) -> str:
        """
        Replaces the region between the markers in `text` with its freshly
        rendered form, raising where the page carries anything other than
        one opening marker followed by one closing marker.

        Each marker is counted across the whole page, so a page whose prose
        names a marker of its own, in backticks for instance, is refused
        rather than split at that mention with the text after it lost.
        """
        counted = text.count(self.opens) == text.count(self.closes) == 1
        if not counted or text.index(self.opens) > text.index(self.closes):
            raise ValueError(
                f"{self.page} carries no single ordered pair of {self.name} markers"
            )
        head = text.partition(self.opens)[0]
        tail = text.partition(self.closes)[2]
        return f"{head}{self.opens}\n\n{self.rendered()}\n\n{self.closes}{tail}"


class Document(Region):
    """
    One file the task writes whole, which carries no markers because its
    format has no comment to hold them.
    """

    @classmethod
    def json(cls, name: str, page: Path, value: Callable[[], object]) -> Self:
        """
        Builds a document holding `value` as JSON written on one line and
        then laid out by `laid`, so every line break in the file is one
        Prose places and the file reads the same however the declaration it
        came from is ordered.
        """
        return cls(
            name     = name,
            page     = page,
            rendered = lambda: cls.laid(f"{to_json(value(), ensure_ascii=False)}\n")
        )

    @staticmethod
    def laid(text: str) -> str:
        """
        Lays out the JSON `text` the way Prose lays out the same text
        read as a Python literal, where `true`, `false`, and `null` read
        as names. Each object's keys fall in the order Prose gives a
        dictionary's, the colons align where Prose aligns them, and Prose
        starts from the line breaks `text` already carries, as it does from
        a Python file's.
        """
        return run(
            [
                # The Prose the environment pins, however the interpreter was started
                Path(get_path("scripts"), "prose"),
                "format",
                "--stdin",
                "--stdin-filename",
                "value.py",
                # `normalize-literals` would requote a string holding a double quote
                "--select",
                "alphabetize-siblings,align-colons,reflow-collections,"
                "strip-stranded-padding,strip-trailing-commas"
            ],
            capture_output = True,
            check          = True,
            encoding       = "utf-8",
            input          = f"value = {text}"
        ).stdout.removeprefix("value = ")

    def spliced(self, text: str) -> str:
        """
        Renders the file afresh, whatever `text` held.
        """
        return self.rendered()
