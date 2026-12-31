"""
Holds the kinds of file `docs:render` writes, each naming where the file on
disk has drifted from what it renders:

- `Region`, the part of a page between a pair of HTML comments
- `Noted`, a region holding a table whose last column is written by hand
- `Document`, a file written whole
- `Footnotes`, the footnote definitions of a Markdown file
- `Layout`, a JSON file written by hand

`Table` beside them writes every table the task renders, and `Bullets` the
list of items a region names.
"""

from abc             import abstractmethod
from collections.abc import Callable, Iterable, Mapping
from difflib         import unified_diff
from json            import dumps
from pathlib         import Path
from pydantic        import BaseModel
from subprocess      import CalledProcessError, check_output, run
from sysconfig       import get_path
from typing          import Any, Self

from tidemark.site.citations.pages   import Page
from tidemark.site.citations.schemas import Bibliography
from tidemark.tooling.repo.schemas   import Finding


class Bullets(BaseModel, extra="forbid", frozen=True):
    """
    A Markdown list of the items a region names, built from one line per
    item.
    """

    items: list[str]

    def __str__(self) -> str:
        """
        Writes the list as Markdown, one item to a line, naming each item
        once in the order it first appears.
        """
        return "\n".join(f"- {item}" for item in dict.fromkeys(self.items))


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
        Rewrites the page where it has drifted, making its folder where none
        stands yet.

        Returns:
            Whether it did.
        """
        committed = self.committed
        rendered  = self.spliced(committed)
        if drifted := rendered != committed:
            self.page.parent.mkdir(exist_ok=True, parents=True)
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
        Writes a description as one table cell holds it, on a single line,
        without the closing period a docstring carries, and with each pipe
        escaped, since a bare one ends the cell even inside a code span.
        """
        return (
            " ".join(text.split())
               .removesuffix(".")
               .replace("|", r"\|")
        )

    @classmethod
    def read(cls, text: str) -> Self:
        """
        Reads the table `text` holds in the form `__str__` writes, each
        header without its bold and each cell as the Markdown it holds,
        where `cell` leaves no bare pipe inside a cell to split it at.
        """
        header, _, *rows = (
            (
                line.removeprefix("| ")
                    .removesuffix(" |")
                    .split(" | ")
            )
            for line in text.splitlines()
        )
        return cls(headers=[cell.strip("*") for cell in header], rows=rows)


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
        `bibliography`.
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
        writes from a declaration, leaving out a file a tool writes whole,
        which `.gitattributes` marks as generated.
        """
        written = {output.page for output in rendered}
        return [
            cls(name="layout", page=page)
            for page in Output.listed(":(attr:!linguist-generated)*.json")
            if page not in written
        ]


class Region(Output):
    """
    One generated region of a page, bracketed by a pair of HTML comments
    named for it.
    """

    rendered: Callable[[], str]

    kept: Callable[[], bool] | None = None
    """
    Reads whether the task leaves what the page holds as it stands, as for
    a file or a table drawn from a store holding nothing to draw it from, or
    none where the task always writes afresh.
    """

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
            name: The region the marker brackets.
            closing: Whether to write the marker that ends the region,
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
            page: The page whose markers are read.
            prefix: What each region's name opens with.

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
        Replaces the region between the markers in `text` with the form
        `written` renders from what the markers hold, raising where the
        page carries anything other than one opening marker followed by one
        closing marker.

        Each marker is counted across the whole page, so a page whose prose
        names a marker of its own, in backticks for instance, is refused.
        """
        counted = text.count(self.opens) == text.count(self.closes) == 1
        if not counted or text.index(self.opens) > text.index(self.closes):
            raise ValueError(
                f"{self.page} carries no single ordered pair of {self.name} markers"
            )
        head, _, rest = text.partition(self.opens)
        held, _, tail = rest.partition(self.closes)
        return "\n\n".join(
            [f"{head}{self.opens}", self.written(held.strip()), f"{self.closes}{tail}"]
        )

    def written(self, held: str) -> str:
        """
        Renders the region afresh, whatever the page holds between its
        markers in `held`, or leaves `held` as it stands where `kept` reads
        so.
        """
        return held if self.kept and self.kept() else self.rendered()


class Document(Region):
    """
    One file the task writes whole, which carries no markers because its
    format has no comment to hold them, beside the tables the package ships
    or the store holds that it is written from, where it is written from
    any, and the command writing those tables.
    """

    command: str | None = None
    """
    The `tidemark` subcommand writing the tables the document is written
    from, such as `schedule`, or none for a document written from the
    repository's declarations alone.
    """

    steps: tuple[str, ...] = ()
    """
    The analysis steps computing those tables, none for tables a command
    writes without the analysis graph.
    """

    tables: tuple[Path, ...] = ()
    """
    Each table the package ships or the store holds that the document is
    written from.
    """

    @staticmethod
    def columned(document: Mapping[str, Any], *keys: str) -> dict[str, Any]:
        """
        Writes the rows `document` holds under each of `keys` as one list
        per field, the fields in the order the first row names them and none
        where it holds no row, and keeps every other entry as it stands.
        """
        return {
            **document,
            **{
                key: {
                    field: [row[field] for row in document[key]]
                    for field in next(iter(document[key]), {})
                }
                for key in keys
            }
        }

    @classmethod
    def json(
        cls,
        name    : str,
        page    : Path,
        value   : Callable[[], object],
        command : str | None                = None,
        kept    : Callable[[], bool] | None = None,
        steps   : tuple[str, ...]           = (),
        tables  : tuple[Path, ...]          = ()
    ) -> Self:
        """
        Builds a document holding `value` as JSON written on one line and
        then laid out by `laid`, so every line break in the file is one
        Prose places and the file reads the same however the declaration it
        came from is ordered, written from `tables` where `command` writes
        any, which `steps` compute where the analysis graph computes them,
        and left as it stands wherever `kept` reads so.
        """
        return cls(
            command  = command,
            kept     = kept,
            name     = name,
            page     = page,
            rendered = lambda: cls.laid(
                f"{dumps(value(), ensure_ascii=False, sort_keys=True)}\n"
            ),
            steps  = steps,
            tables = tables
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
        Renders the file afresh, whatever `text` held, or leaves `text` as
        it stands where `kept` reads so.
        """
        return self.written(text)


class Noted(Region):
    """
    One generated region holding a table whose last column is written by
    hand, where a render keeps the note each row holds beside its first cell
    and writes every other cell from the declaration.
    """

    rendered: Callable[[dict[str, str]], str]

    def written(self, held: str) -> str:
        """
        Renders the table from the last cell of each row `held` carries,
        keyed by the row's first cell.
        """
        return self.rendered({row[0]: row[-1] for row in Table.read(held).rows})
