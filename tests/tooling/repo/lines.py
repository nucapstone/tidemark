"""
Pins what a `Line` reads out of one line of published prose, covering each
mark and word it bans, each local path it names, the spans it drops before a
prose check, and the words it counts.
"""

from pytest import mark, param

from tidemark.tooling.repo.lines import Line


@mark.parametrize(
    ("text", "banned"),
    [
        param("A pause — here", [("em-dash", "—")], id="em-dash"),
        param("A pause; here", [("semicolon connective", ";")], id="semicolon"),
        param("A footgun here", [("banned word", "footgun")], id="footgun"),
        param("It is, namely, so", [("banned word", "namely")], id="namely"),
        param("A FOOTGUN here", [("banned word", "footgun")], id="word-in-capitals"),
        param("A (footgun) here", [("banned word", "footgun")], id="word-in-brackets"),
        param("A footguns here", [], id="longer-word"),
        param("A plain line", [], id="clean"),
        param(
            "A footgun; here",
            [("semicolon connective", ";"), ("banned word", "footgun")],
            id = "mark-before-word"
        )
    ]
)
def test_a_line_names_each_banned_mark_and_word(
    banned : list[tuple[str, str]],
    text   : str
):
    """
    Pins the kind and the token `banned` reports, the marks first, with a
    word matched on its own boundaries whatever its case.
    """
    assert Line(text=text).banned == banned


@mark.parametrize(
    ("text", "cited"),
    [
        param("At ~/Documents/x", ["~/Documents/"], id="documents"),
        param("At ~/Projects/x", ["~/Projects/"], id="projects"),
        param("At ~/.claude/x", ["~/.claude/"], id="configuration"),
        param("At /Users/me/x", ["/Users/"], id="home"),
        param("At docs/boards/x", ["docs/boards/"], id="boards"),
        param("At docs/class/x", ["docs/class/"], id="class"),
        param("At docs/identity/x", ["docs/identity/"], id="identity"),
        param("At docs/papers/x", ["docs/papers/"], id="papers"),
        param("At docs/unfiled/x", ["docs/unfiled/"], id="unfiled"),
        param("At `docs/unfiled/x`", ["docs/unfiled/"], id="inside-a-code-span"),
        param("At [x](docs/unfiled/x.md)", ["docs/unfiled/"], id="relative-link"),
        param("At ~/.cache/x", [], id="cache"),
        param("At docs/pages/x.md", [], id="tracked-docs"),
        param("At mydocs/unfiled/x", [], id="prefix-mid-token"),
        param("At [x](https://a.org/docs/unfiled/x)", [], id="web-link")
    ]
)
def test_a_line_names_each_local_path_it_cites(cited: list[str], text: str):
    """
    Pins each prefix `cited` reads, and the paths it clears, meaning a
    tracked page, a cache, a token's tail, and the address of a web link.
    """
    assert Line(text=text).cited == cited


@mark.parametrize(
    ("text", "kept"),
    [
        param("The call `a; b` runs", "The call runs", id="code-span"),
        param(
            "Align ``;`` and ``->`` tokens",
            "Align and tokens",
            id = "double-backtick"
        ),
        param("A word `and an open span", "A word", id="unclosed-span"),
        param("See https://x.org/a;b now", "See now", id="bare-address"),
        param("See http://x.org/a;b now", "See now", id="bare-http-address"),
        param("See <https://x.org/a;b> now", "See now", id="autolink"),
        param("See (https://x.org/a;b) now", "See now", id="parenthesized-address"),
        param("See [the page](https://x.org/a;b) now", "See [the page] now", id="link"),
        param(
            "See [the page](http://x.org/a;b) now",
            "See [the page] now",
            id = "http-link"
        )
    ]
)
def test_a_line_drops_the_spans_a_prose_check_skips(kept: str, text: str):
    """
    Pins the text `outside_code` keeps, which leaves out each code span,
    including one nobody closed, and each web address.
    """
    assert Line(text=text).outside_code.text == kept


def test_a_line_keeps_the_words_around_a_link():
    """
    Pins that `outside_links` drops an address and leaves the sentence
    around it readable.
    """
    assert Line(
        text = "See https://example.com/x for more"
    ).outside_links.text == "See for more"


@mark.parametrize(
    ("text", "unbolded"),
    [
        param(
            "**[A](https://tidemark.fyi/a)**, [b](https://tidemark.fyi/b), "
            "https://tidemark.fyi/c",
            ["https://tidemark.fyi/b", "https://tidemark.fyi/c"],
            id = "https"
        ),
        param(
            "**[A](http://tidemark.fyi/a)**, http://tidemark.fyi/c",
            ["http://tidemark.fyi/c"],
            id = "http"
        )
    ]
)
def test_a_line_names_each_site_address_outside_bold(text: str, unbolded: list[str]):
    """
    Pins that a bold link clears while a plain link and a bare address on
    the same line are both named, over `http` as over `https`.
    """
    assert Line(text=text).unbolded == unbolded


@mark.parametrize(
    ("text", "count"),
    [
        param("Three plain words", 3, id="plain"),
        param("A `code span with spaces` counts once", 4, id="code-span"),
        param("A [linked page](https://tidemark.fyi/a) here", 4, id="link-address"),
        param("A <https://tidemark.fyi/a> here", 2, id="autolink"),
        param("- A bullet --- and a rule", 5, id="marks-without-letters")
    ]
)
def test_a_line_counts_its_words(count: int, text: str):
    """
    Pins what counts as a word, the count every length check reads.
    """
    assert Line(text=text).word_count == count
