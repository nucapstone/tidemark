"""
Declares `Line`, one line of published prose, and the checks it is held
to, meaning the marks and the words `writing-style.md` rules out, the local
paths no draft cites, and the spans a scan drops before reading a line. The
draft lint and the advisory tests both read it.
"""

from pydantic import BaseModel
from re       import IGNORECASE, Pattern, compile
from typing   import ClassVar, Self


class Line(BaseModel, extra="forbid", frozen=True):
    """
    One line of a draft or one whole advisory entry. Every check reads
    the whole string, so the verdict does not depend on which of the two
    it holds.
    """

    address: ClassVar[Pattern[str]] = compile(r"\]\(https?://[^)\s]*\)")
    """
    The target of a Markdown link that is a web address, meaning the
    parenthesized address after the closing `]`, whereas a relative target
    stays in the line so a local path it names is still read.
    """

    # The lookbehind keeps a prefix from matching mid-token, so `mydocs/` stays clear.
    local: ClassVar[Pattern[str]] = compile(
        r"(?<![\w.])("
        r"~/Documents/|~/\.claude/|/Users/"
        r"|docs/class/|docs/identity/|docs/papers/|docs/unfiled/"
        r")"
    )
    """
    The parent-level trees alone, since the repository's own `docs/` is
    tracked and ships as the site, and the documentation and configuration
    homes under `~/`, leaving `~/.cache` alone.
    """

    marks: ClassVar[dict[str, str]] = {"em-dash": "—", "semicolon connective": ";"}
    """
    Each banned mark, under the label a report gives it.
    """

    span  : ClassVar[Pattern[str]] = compile(r"(`+).*?\1")
    words : ClassVar[Pattern[str]] = compile(r"\b(footgun|namely)\b", IGNORECASE)

    text: str

    @property
    def banned(self) -> list[tuple[str, str]]:
        """
        Names the kind and the token of every banned span the line carries,
        the marks first and then the words, each word matched on its own
        boundaries so a neighboring dash or slash never hides it, and
        whatever its case.
        """
        return [
            *((kind, mark) for kind, mark in self.marks.items() if mark in self.text),
            *(
                ("banned word", word.lower()) for word in self.words.findall(self.text)
            )
        ]

    @property
    def cited(self) -> list[str]:
        """
        Names every local path the line cites outside a link, keeping code
        spans, since a backticked citation still ships.
        """
        return self.local.findall(self.outside_links.text)

    @property
    def outside_code(self) -> Self:
        """
        Drops every inline code span and every web address, so a prose
        check never fires on code or on an address. A span opens and
        closes on a run of backticks of the same length, which covers the
        double-backtick form a punctuation token takes, and an unclosed run
        leaves its tail out as well, since a span a writer never closed is
        not prose either.
        """
        unspanned = type(self)(text=self.span.sub(" ", self.text).partition("`")[0])
        return unspanned.outside_links

    @property
    def outside_links(self) -> Self:
        """
        Drops every web address, whether it stands alone or as the target
        of a Markdown link, since an address carries path segments and query
        semicolons that are not the sentence's own.
        """
        return type(self)(
            text = " ".join(
                word
                for word in self.address.sub("]", self.text).split()
                if not word.startswith(("http://", "https://"))
            )
        )
