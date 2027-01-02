"""
Pins the form of the prose each page under `docs/pages/` writes by hand,
meaning its lines outside the regions `docs:render` writes, the tables,
the footnote definitions, the quoted passages, the markup, and the code.
The cases cover the marks and words no page carries, the reader no page
addresses, the form the project's name takes, and the stakeholder a page
introduces before naming that role alone.
"""

from collections.abc import Callable
from common.repo     import ROOT
from itertools       import chain, pairwise, repeat
from markdown_it     import MarkdownIt
from pytest          import fixture, mark, param
from re              import DOTALL, IGNORECASE, compile
from subprocess      import check_output

from tidemark.site.docs.outputs   import Region
from tidemark.tooling.repo.drafts import Body
from tidemark.tooling.repo.lines  import Line

pytestmark = mark.reads("docs/pages", lists=["docs/pages"])


def addressed(text: str) -> dict[int, str]:
    """
    Maps the number of each handwritten line of `text` that addresses its
    reader in the second person to that line.
    """
    reader = compile(r"\byou(r|rs|rself|rselves)?\b", IGNORECASE)

    return {
        number: line
        for number, line in handwritten(text).items()
        if reader.search(line)
    }


def emphasized(text: str) -> list[tuple[bool, list[str]]]:
    """
    Lists each use of the project's name in the lines `written` keeps
    of `text`, beside whether a heading holds it and the marker of every
    emphasis enclosing it, outermost first.

    The lines parse whole as Markdown blocks with their code spans in place,
    so emphasis spanning a code span or a line break reaches the name as
    much as emphasis right beside it, and a name inside a code span or a web
    address is no use of it.
    """
    name   = compile(r"(?<!\w)Tidemark(?!\w)")
    blocks = MarkdownIt("commonmark").parse("\n".join(written(text).values()))
    found  = []
    for opening, block in pairwise(blocks):
        markers = []
        for token in block.children or []:
            match token.type:
                case "em_open" | "strong_open"   : markers.append(token.markup)
                case "em_close" | "strong_close" : markers.pop()
                case "text":
                    found += repeat(
                        (opening.type == "heading_open", list(markers)),
                        len(name.findall(Line(text=token.content).outside_links.text))
                    )

    return found


def handwritten(text: str) -> dict[int, str]:
    """
    Maps the number of each line of prose `text` writes by hand, counted
    from one, to that line as `Line.outside_code` leaves it, keeping only
    the lines `written` keeps that hold any prose once their code spans and
    web addresses are gone.
    """
    return {
        number: prose
        for number, line in written(text).items()
        if (prose := Line(text=line).outside_code.text)
    }


def written(text: str) -> dict[int, str]:
    """
    Maps the number of each line of `text`, counted from one, to that line
    as the page writes it, or to an empty line where the page does not write
    it itself.

    A line between a region's markers is rendered from a declaration, and
    a line of a fenced block, a table row, a footnote definition, a quoted
    passage, and a line of markup each carry text that is not the page's own
    sentence, so each of them is emptied.
    """
    region = compile(
        f"{Region.marker(r'([\w-]+)')}.*?{Region.marker(r'\1', closing=True)}",
        DOTALL
    )

    return {
        number: (
            ""
            if Line(text=line).outside_code.text.startswith(("|", "[^", ">", "<"))
            else line
        )
        for number, line in Body(
            text = region.sub(lambda held: "\n" * held[0].count("\n"), text)
        ).unfenced
    }


def marked(text: str) -> dict[int, list[tuple[str, str]]]:
    """
    Maps the number of each handwritten line of `text` that carries a mark
    or a word the draft lint bans to the kind and the token of each one.
    """
    return {
        number: banned
        for number, line in handwritten(text).items()
        if (banned := Line(text=line).banned)
    }


def misnamed(text: str) -> list[str]:
    """
    Lists each use of the project's name in the handwritten lines of `text`
    that breaks the form a page gives it, written with the asterisks or
    underscores of every emphasis enclosing it. A heading takes the name
    plain, and the other lines take it in bold italics at the first use and
    plain italics at every later one, so a use with no emphasis breaks it
    too. Bold italics are one bold and one italic emphasis in asterisks,
    so italics nested three deep break the form even though their markers
    read alike.
    """
    due = chain([["*", "**"]], repeat(["*"]))

    return [
        f"{''.join(markers)}Tidemark{''.join(reversed(markers))}"
        for title, markers in emphasized(text)
        if sorted(markers) != ([] if title else next(due))
    ]


def unintroduced(text: str) -> bool:
    """
    Whether the handwritten lines of `text` name the stakeholder with no
    text up to the end of the sentence first naming it naming the Coastal
    Dynamics Lab. That sentence ends at the end of its line, or at a period,
    a question mark, or an exclamation mark before a space, with any closing
    emphasis, quote, or bracket between them. A period after a single letter
    that opens a word or follows another period, as in `U.S.`, ends the
    sentence only where the next word opens on a digit or is a word that
    opens sentences rather than names, such as `The` or `It`, so the name
    `U.S. Census Bureau` stays inside one sentence.
    """
    opener = (
        "A|After|All|An|And|As|At|Because|Before|Both|But|By|Each|Every|For|From|"
        "He|Her|His|How|However|I|If|In|It|Its|Many|More|Most|No|On|Once|Our|She|"
        "Since|So|Some|That|The|Their|Then|There|These|They|This|Those|Thus|To|We|"
        "What|When|Where|Which|While|Who|Why|With|Yet"
    )
    closing = r"[*_\"'”’)\]]*"
    stop    = (
        rf"[!?]|(?<![\s.(][A-Za-z])\."
        rf"|\.(?={closing}\s+[*_\"'“‘(\[]*(?:\d|(?:{opener})\b))"
    )
    head, role, rest = "\n".join(handwritten(text).values()).partition("stakeholder")

    return (
        bool(role)
        and "Coastal Dynamics Lab" not in head + compile(
            rf"(?:{stop}){closing}\s|\n"
        ).split(role + rest, maxsplit=1)[0]
    )


@fixture(scope="module")
def tracked() -> dict[str, str]:
    """
    Reads the text of every Markdown page git tracks under `docs/pages/`,
    under the page's path from the checkout.
    """
    return {
        page: (ROOT / page).read_text(encoding="utf-8")
        for page in check_output(
            ["git", "ls-files", "docs/pages/*.md"],
            cwd  = ROOT,
            text = True
        ).splitlines()
    }


@mark.parametrize(
    ("text", "kept"),
    [
        param("A plain line", {1: "A plain line"}, id="sentence"),
        param("## A Heading", {1: "## A Heading"}, id="heading"),
        param("- A bullet", {1: "- A bullet"}, id="bullet"),
        param("One\n\n   Two", {1: "One", 3: "Two"}, id="blank-line-between"),
        param("Runs `a; b` first", {1: "Runs first"}, id="code-span"),
        param("See [it](https://x.org/a;b) first", {1: "See [it] first"}, id="address"),
        param("| **A** | b; c |", {}, id="table-row"),
        param("[^key]: Author; Title", {}, id="footnote-definition"),
        param("> A quoted; passage", {}, id="quoted-passage"),
        param("<summary>Every value; as a table</summary>", {}, id="markup"),
        param("One\n```bash\na; b\n```\nTwo", {1: "One", 5: "Two"}, id="fenced-block"),
        param(
            "One\n<!-- tidemark-a-b_1 -->\nTwo; three\n<!-- /tidemark-a-b_1 -->\nFour",
            {1: "One", 5: "Four"},
            id = "rendered-region"
        ),
        param(
            "<!-- tidemark-a -->\nOne;\n<!-- /tidemark-a -->\nTwo\n"
            "<!-- tidemark-b -->\nThree;\n<!-- /tidemark-b -->",
            {4: "Two"},
            id = "sentence-between-two-regions"
        ),
        param(
            "<!-- tidemark-a -->\nOne\n<!-- /tidemark-b -->\nTwo",
            {2: "One", 4: "Two"},
            id = "markers-of-two-names"
        )
    ]
)
def test_the_handwritten_lines_leave_out_what_a_page_does_not_write_itself(
    kept : dict[int, str],
    text : str
):
    """
    Pins the lines `handwritten` keeps under the numbers a reader counts,
    each without its code spans and web addresses, and that it drops a table
    row, a footnote definition, a quoted passage, markup, a fenced block,
    and whatever sits between one region's own pair of markers.
    """
    assert handwritten(text) == kept


@mark.parametrize(
    ("check", "text", "found"),
    [
        param(marked, "A pause — here", {1: [("em-dash", "—")]}, id="em-dash"),
        param(
            marked,
            "One\n\nA pause; here",
            {3: [("semicolon connective", ";")]},
            id = "semicolon"
        ),
        param(marked, "It is, namely, so", {1: [("banned word", "namely")]}, id="word"),
        param(marked, "A pause, and so on", {}, id="comma-and-connective"),
        param(marked, "| a — b | c; d |", {}, id="marks-in-a-table-row"),
        param(addressed, "So you can pan", {1: "So you can pan"}, id="you"),
        param(addressed, "Your key stays", {1: "Your key stays"}, id="your"),
        param(
            addressed,
            "Try panning it yourself",
            {1: "Try panning it yourself"},
            id = "yourself"
        ),
        param(addressed, "Select a slide", {}, id="imperative"),
        param(addressed, "The young bayou", {}, id="longer-words"),
        param(addressed, "> You must give credit", {}, id="you-in-a-quoted-passage"),
        param(misnamed, "***Tidemark*** reads", [], id="first-use-in-bold-italics"),
        param(
            misnamed,
            "***Tidemark*** reads.\n\nThen *Tidemark*'s fit and *Tidemark* again.",
            [],
            id = "later-uses-in-italics"
        ),
        param(misnamed, "# Tidemark in Ten Minutes", [], id="name-in-a-title"),
        param(
            misnamed,
            "What *Tidemark* adds",
            ["*Tidemark*"],
            id = "first-use-in-italics"
        ),
        param(
            misnamed,
            "***Tidemark*** reads.\n\nThen ***Tidemark*** again.",
            ["***Tidemark***"],
            id = "second-use-in-bold-italics"
        ),
        param(
            misnamed,
            "***Tidemark*** reads, and **Tidemark** fits.",
            ["**Tidemark**"],
            id = "later-use-in-bold"
        ),
        param(misnamed, "What Tidemark adds", ["Tidemark"], id="first-use-plain"),
        param(
            misnamed,
            "***Tidemark*** reads, and Tidemark's fit holds.",
            ["Tidemark"],
            id = "later-use-plain"
        ),
        param(
            misnamed,
            "What _Tidemark_ adds",
            ["_Tidemark_"],
            id = "first-use-in-underscore-italics"
        ),
        param(
            misnamed,
            "What __Tidemark__ adds",
            ["__Tidemark__"],
            id = "first-use-in-underscore-bold"
        ),
        param(
            misnamed,
            "***Tidemark*** reads, and _Tidemark_ fits.",
            ["_Tidemark_"],
            id = "later-use-in-underscore-italics"
        ),
        param(
            misnamed,
            "## **Tidemark**\n\n***Tidemark*** reads.",
            ["**Tidemark**"],
            id = "name-emphasized-in-a-heading"
        ),
        param(
            misnamed,
            "## **What Tidemark Measures**\n\n***Tidemark*** reads.",
            ["**Tidemark**"],
            id = "emphasis-around-a-whole-heading"
        ),
        param(
            misnamed,
            "## **[Tidemark](../index.md)**\n\n***Tidemark*** reads.",
            ["**Tidemark**"],
            id = "emphasis-around-a-link-in-a-heading"
        ),
        param(
            misnamed,
            "***[Tidemark](../index.md)*** reads, then *the Tidemark fit* holds.",
            [],
            id = "uses-inside-a-link-and-a-phrase-in-their-form"
        ),
        param(
            misnamed,
            "***Tidemark*** reads, and **the Tidemark fit** holds.",
            ["**Tidemark**"],
            id = "later-use-inside-a-bold-phrase"
        ),
        param(
            misnamed,
            "## **Tidemark and `fetch`**\n\n***Tidemark*** reads.",
            ["**Tidemark**"],
            id = "emphasis-around-a-heading-ending-in-code"
        ),
        param(
            misnamed,
            "***Tidemark*** reads.\n\nThe next section covers **running\n*Tidemark***.",
            ["***Tidemark***"],
            id = "emphasis-spanning-a-line-break"
        ),
        param(
            misnamed,
            "*See *How *Tidemark* Works* for details.*",
            ["***Tidemark***"],
            id = "first-use-in-italics-nested-three-deep"
        ),
        param(
            misnamed,
            "***Tidemark*** reads, then `Tidemark` and https://x.org/Tidemark run.",
            [],
            id = "uses-in-code-and-an-address"
        ),
        param(
            misnamed,
            "# Tidemark\n\n***Tidemark*** reads, then *Tidemark* fits.",
            [],
            id = "title-before-the-first-use"
        ),
        param(
            unintroduced,
            "The project's stakeholder, the Coastal Dynamics Lab, holds each one.",
            False,
            id = "introduced-in-the-sentence"
        ),
        param(
            unintroduced,
            "The Coastal Dynamics Lab runs it.\n\nThe stakeholder's values stay out.",
            False,
            id = "introduced-on-an-earlier-line"
        ),
        param(unintroduced, "A gauge reads the water.", False, id="never-named"),
        param(
            unintroduced,
            "The stakeholder's values stay out.",
            True,
            id = "named-alone"
        ),
        param(
            unintroduced,
            "The stakeholder's values stay out.\n\nThe Coastal Dynamics Lab runs it.",
            True,
            id = "introduced-on-a-later-line"
        ),
        param(
            unintroduced,
            "The stakeholder's values stay out. The Coastal Dynamics Lab runs it.",
            True,
            id = "introduced-in-a-later-sentence-of-the-line"
        ),
        param(
            unintroduced,
            "The project has a *stakeholder.* The Coastal Dynamics Lab holds each one.",
            True,
            id = "introduced-after-a-sentence-ending-in-emphasis"
        ),
        param(
            unintroduced,
            "The stakeholder is a U.S. research group, the Coastal Dynamics Lab, "
            "which holds each one.",
            False,
            id = "introduced-after-an-initialism"
        ),
        param(
            unintroduced,
            "The stakeholder is based in the U.S. The Coastal Dynamics Lab holds "
            "each one.",
            True,
            id = "introduced-after-a-sentence-ending-in-an-initialism"
        ),
        param(
            unintroduced,
            "The stakeholder using U.S. Census Bureau maps is the Coastal Dynamics "
            "Lab.",
            False,
            id = "introduced-after-a-name-opening-on-an-initialism"
        ),
        param(
            unintroduced,
            "The stakeholder is based in the U.S. 2025 brought the Coastal Dynamics "
            "Lab in.",
            True,
            id = "introduced-after-a-sentence-ending-in-an-initialism-before-a-year"
        ),
        param(
            unintroduced,
            "Did the stakeholder choose site A? The Coastal Dynamics Lab holds each "
            "one.",
            True,
            id = "introduced-after-a-question-ending-in-a-single-letter"
        ),
        param(
            unintroduced,
            "The stakeholder picked site A. The Coastal Dynamics Lab holds each one.",
            True,
            id = "introduced-after-a-sentence-ending-in-a-single-letter"
        ),
        param(
            unintroduced,
            "| Coastal Dynamics Lab |\n\nThe stakeholder's values stay out.",
            True,
            id = "introduced-only-in-a-table-row"
        )
    ]
)
def test_a_check_reports_what_breaks_its_rule_in_a_pages_own_prose(
    check : Callable[[str], object],
    found : object,
    text  : str
):
    """
    Pins what each check reports for a page's text from both sides of its
    rule, reading only the lines the page writes by hand.
    """
    assert check(text) == found


def test_the_tracked_pages_reach_the_home_page_and_the_pages_beneath_it(
    tracked: dict[str, str]
):
    """
    Asserts that the pages the checks read include the home page and a page
    of a section, so no check passes over an empty listing.
    """
    assert {"docs/pages/findings/summary.md", "docs/pages/index.md"} <= tracked.keys()


@mark.parametrize(
    "check",
    [
        param(marked, id="no-banned-mark-or-word"),
        param(addressed, id="no-second-person"),
        param(misnamed, id="the-name-in-its-form"),
        param(unintroduced, id="the-stakeholder-introduced")
    ]
)
def test_no_tracked_page_breaks_a_rule_in_its_own_prose(
    check   : Callable[[str], object],
    tracked : dict[str, str]
):
    """
    Asserts that no page under `docs/pages/` carries, in the prose it
    writes by hand, an em-dash, a semicolon, or a banned word, a sentence
    in the second person, the project's name with emphasis in a heading or
    outside bold italics at its first use and plain italics after, or the
    stakeholder named before the Coastal Dynamics Lab is.
    """
    assert {
        page: found
        for page, text in tracked.items()
        if (found := check(text))
    } == {}
