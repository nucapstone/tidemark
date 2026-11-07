"""
Holds `Page`, one Markdown file parsed the way the site parses a page.
It finds each entry the file cites, a study or a data product, and each
footnote definition it carries, and rebuilds the file's text with the
definition of every cited entry taken from `docs/references.bib`. The
task behind `docs:render` runs it over every tracked Markdown file, so a
contributor types only the footnote marker, such as `[^lichtman2025]`, and
the task writes its definition.
"""

from difflib           import SequenceMatcher
from functools         import cached_property
from markdown_it       import MarkdownIt
from markdown_it.token import Token
from mdit_py_plugins.footnote import footnote_plugin
from more_itertools           import unique_everseen
from pydantic                 import BaseModel
from re import fullmatch

from tidemark.site.citations.schemas import Bibliography, Cited


class Mismatch(BaseModel, extra="forbid", frozen=True):
    """
    One line, counted from one, where a page differs from the form
    `Page.cited` writes it in. It names the entry whose definition differs
    there, or no entry where only the blank lines around the definitions
    differ.
    """

    line : int
    key  : str | None = None

    @property
    def problem(self) -> str:
        """
        Describes what differs at the line, in the words the task's
        annotation prints.
        """
        if self.key:
            return (
                f"the {self.key} footnote differs from its entry in "
                f"{Bibliography.file} or sits out of the order the file first "
                "cites it in"
            )
        return "the blank lines around the footnote definitions have drifted"


class Page(BaseModel, extra="forbid", frozen=True):
    """
    One Markdown file's text, where a footnote whose label takes the form
    of an entry's key cites that entry, and a footnote under any other label
    stays as the file writes it.
    """

    text: str

    @cached_property
    def citations(self) -> list[tuple[int, str]]:
        """
        Finds every marker citing an entry, in the order a reader meets
        them.

        Returns:
            Each marker's key beside the first line, counted from one, of the
            block it sits in.
        """
        return [
            (token.map[0] + 1, child.meta["label"])
            for token in self.tokens
            for child in token.children or []
            if child.type == "footnote_ref" and self.keyed(child)
        ]

    @cached_property
    def definitions(self) -> dict[int, str]:
        """
        Finds every line a definition of an entry spans, including the blank
        lines the parser reads as part of it.

        Returns:
            The key each such line defines, under the line's index counted
            from zero.
        """
        return {
            line: token.meta["label"]
            for token in self.tokens
            if token.type == "footnote_reference_open" and self.keyed(token)
            for line in range(*token.map)
        }

    @cached_property
    def lines(self) -> list[str]:
        """
        Splits the text into its lines at each newline alone, as markdown-it
        does, without their line endings.
        """
        return self.text.removesuffix("\n").split("\n")

    @cached_property
    def tokens(self) -> list[Token]:
        """
        Parses the text into markdown-it's tokens, each one an element
        the parser found, such as the opening of a paragraph or a footnote
        marker. The parser runs markdown-it's default rules with HTML
        enabled, as VitePress does, and the footnote plugin ported from the
        one VitePress bundles.

        The plugin matches every marker whether or not the page defines it,
        and the rule that gathers the definitions at the end of the page is
        switched off, so each definition keeps the lines it spans. A text
        holding no `[^` marks no footnote and is left unparsed.
        """
        if "[^" not in self.text:
            return []

        return MarkdownIt("js-default", {"html": True}).use(
            footnote_plugin,
            always_match_refs = True
        ).disable("footnote_tail").parse(self.text)

    def cited(self, bibliography: Bibliography) -> str:
        """
        Rebuilds the page's text with every definition of an entry removed,
        then sets the definition of each entry it cites at its end, in the
        order the page first cites each one, as `Bibliography.cite` writes
        them. A page that cites no entry and defines none is returned as
        it stands.

        Raises:
            ValueError: Where a marker's key names no entry in
                        `bibliography`, naming the line of each such marker.
        """
        if unknown := [
            f"line {line}: {key} names no entry in {bibliography.file}"
            for line, key in self.citations
            if key not in bibliography.entries
        ]:
            raise ValueError("\n".join(unknown))

        keys    = dict.fromkeys(key for _, key in self.citations)
        dropped = self.definitions
        if not keys and not dropped:
            return self.text

        body = "\n".join(
            line for index, line in enumerate(self.lines) if index not in dropped
        ).rstrip()
        return f"{body}\n\n{bibliography.cite(*keys)}\n" if keys else f"{body}\n"

    def drifted(self, bibliography: Bibliography) -> list[Mismatch]:
        """
        Compares the page with the form `cited` writes it in, line by line.

        Returns:
            One mismatch per entry whose definition differs, is missing, or
            is out of place. A definition the page holds is reported at its
            own line, and one the page lacks at the line it would be written
            ahead of, or at the page's last line where it belongs past the
            end. A change to the blank lines around the definitions alone
            yields one mismatch naming no entry, since a blank line never
            names the definition it follows.
        """
        written  = Page(text=self.cited(bibliography))
        reported = []

        for tag, low, high, start, end in SequenceMatcher(
            None,
            self.lines,
            written.lines,
            autojunk = False
        ).get_opcodes():
            if tag == "equal":
                continue
            spot  = min(low + 1, len(self.lines))
            found = [
                (index + 1, self.definitions.get(index))
                for index in range(low, high)
                if self.lines[index]
            ] + [
                (spot, written.definitions.get(index))
                for index in range(start, end)
                if written.lines[index]
            ]
            reported += [Mismatch(
                key  = key,
                line = line
            ) for line, key in found if key] or [Mismatch(line=spot)]

        return list(
            unique_everseen(
                reported,
                key = lambda mismatch: mismatch.key or mismatch.line
            )
        )

    @staticmethod
    def keyed(token: Token) -> bool:
        """
        Tells whether a footnote token's label takes the form of an entry's
        key.
        """
        return fullmatch(Cited.form, token.meta.get("label", "")) is not None
