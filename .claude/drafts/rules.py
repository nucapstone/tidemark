"""
Declares what every piece of published prose is held to, meaning the marks
and the words `writing-style.md` rules out and the spans a scan drops before
reading a line, so the draft lint and the advisory tests hold one set of
rules rather than a copy each.

`banned` reads a whole string, so a caller hands it one line of a draft or
one advisory entry and reads the same verdict either way.
"""

from re import IGNORECASE, compile

# The lookbehind keeps a prefix from matching mid-token, so `mydocs/unfiled/`
# stays clear. The repository's own `docs/` is tracked and is the site, so only
# its parent-level namesakes are listed, and a `~/` narrows to the
# documentation and configuration homes, leaving `~/.cache` alone.
LOCAL_PATH = compile(
    r"(?<![\w.])("
    r"~/Documents/|~/\.claude/|/Users/|docs/unfiled/|docs/class/|docs/identity/"
    r")"
)
# Each key is the label a report gives the mark it found.
MARKS = {"em-dash": "—", "semicolon connective": ";"}
WORDS = compile(r"\b(footgun|namely)\b", IGNORECASE)


def banned(text: str) -> list[tuple[str, str]]:
    """
    Returns the kind and the token of every banned span `text` carries, the
    marks first and then the words, each word matched on its own boundaries
    so a neighbouring dash or slash never hides it, and whatever its case.
    """
    return [
        *((kind, mark) for kind, mark in MARKS.items() if mark in text),
        *(
            ("banned word", found.group().lower())
            for found in WORDS.finditer(text)
        )
    ]


def outside_code(line: str) -> str:
    """
    Returns `line` with every inline code span dropped beside every link, so
    a prose check never fires on code. An odd backtick leaves its tail out
    as well, since a span a writer never closed is not prose either.
    """
    spans = line.split("`")

    return outside_links(
        line = " ".join(part for index, part in enumerate(spans) if not index % 2)
    )


def outside_links(line: str) -> str:
    """
    Returns `line` with every link dropped, since an external address
    carries path segments and query semicolons that are not the sentence's
    own.
    """
    return " ".join(
        word for word in line.split() if not word.startswith(("http://", "https://"))
    )
