"""
Pins what `drafts.lint` reports for a draft bound for GitHub, covering each
local path prefix, each banned mark and word, the spans it reads past, and
the exit status each run returns.

A case names a draft rather than a scan, because `check` is what `/deliver`
runs and a finding it drops is a sentence that reaches GitHub unread.
"""

from io      import StringIO
from pathlib import Path
from pytest  import CaptureFixture, MonkeyPatch, mark, param

from drafts.lint  import check, main, prose
from drafts.rules import banned, outside_code, outside_links

CLEARED = [
    param("The site page at docs/pages/index.md", id="tracked-docs-page"),
    param("A word like mydocs/unfiled/x", id="prefix-mid-token"),
    param("See https://example.com/docs/unfiled/x", id="link-carrying-a-prefix"),
    param("See https://example.com/a?b=1;c=2", id="link-carrying-a-semicolon"),
    param("The call `a; b` runs", id="semicolon-in-a-code-span"),
    param("Align ``;`` and ``->`` tokens", id="semicolon-in-a-double-backtick-span"),
    param("The word footguns is not it", id="longer-word-holding-a-banned-one"),
    param("A plain sentence with nothing in it", id="clean-line")
]
FINDINGS = [
    param("A note at /Users/me/x.md", "local-only path", "/Users/", id="home-absolute"),
    param(
        "The spec at docs/unfiled/0.2/x.md",
        "local-only path",
        "docs/unfiled/",
        id = "unfiled-spec"
    ),
    param(
        "The cadence at docs/class/x.md",
        "local-only path",
        "docs/class/",
        id = "class-file"
    ),
    param(
        "The monogram at docs/identity/x.svg",
        "local-only path",
        "docs/identity/",
        id = "identity-file"
    ),
    param(
        "The folder ~/Documents/Projects/x",
        "local-only path",
        "~/Documents/",
        id = "documents-folder"
    ),
    param("The global ~/.claude/x.json", "local-only path", "~/.claude/", id="global"),
    param(
        "The study at docs/papers/watson2011.pdf",
        "local-only path",
        "docs/papers/",
        id = "paper-pdf"
    ),
    param("A clause — joined", "em-dash", "—", id="em-dash"),
    param("A clause; joined", "semicolon connective", ";", id="semicolon"),
    param("It is a footgun", "banned word", "footgun", id="banned-word"),
    param("It is, namely, this", "banned word", "namely", id="banned-word-in-commas"),
    param("It is a FOOTGUN", "banned word", "footgun", id="banned-word-upper")
]


def test_a_backticked_local_path_still_fires(tmp_path: Path):
    """
    Pins that wrapping a citation in backticks does not clear it, since the
    backticks ship to GitHub with the sentence around them.
    """
    draft = written("The spec at `docs/unfiled/0.2/x.md` says so.\n", tmp_path)

    assert [kind for _, kind, _, _ in check(draft)] == ["local-only path"]


def test_a_fenced_block_clears_the_prose_checks(tmp_path: Path):
    """
    Pins that a fenced block's contents reach no prose check, while a local
    path inside one still fires, since the path scan reads every raw line.
    """
    draft = written("```bash\ngit x; echo — docs/class/x.md\n```\n", tmp_path)

    assert [kind for _, kind, _, _ in check(draft)] == ["local-only path"]


def test_a_missing_draft_reports_it_as_unreadable(tmp_path: Path):
    """
    Pins that a path matching no file reports one finding naming the path
    rather than raising.
    """
    findings = check(str(tmp_path / "absent.md"))

    assert [(number, kind) for number, kind, _, _ in findings] == [(0, "unreadable")]


@mark.parametrize("line", CLEARED)
def test_a_line_the_rules_clear_reports_nothing(line: str, tmp_path: Path):
    """
    Pins each shape that reads like a violation and is not one.
    """
    assert check(written(f"{line}\n", tmp_path)) == []


def test_a_reported_finding_carries_its_line_and_snippet(tmp_path: Path):
    """
    Pins the whole tuple for one finding, so the order a sort reads and the
    snippet a report prints are both held.
    """
    draft = written("A clean line.\nA note at /Users/me/x.md here.\n", tmp_path)

    assert check(draft) == [
        (2, "local-only path", "/Users/", "A note at /Users/me/x.md here.")
    ]


def test_every_banned_word_on_one_line_is_reported(tmp_path: Path):
    """
    Pins that a line carrying two banned words reports both, since a scan
    stopping at the first leaves the second to reach GitHub.
    """
    draft = written("It says footgun and namely together.\n", tmp_path)

    assert [token for _, _, token, _ in check(draft)] == ["footgun", "namely"]


@mark.parametrize(("line", "kind", "token"), FINDINGS)
def test_each_violation_reports_its_kind_and_token(
    kind     : str,
    line     : str,
    token    : str,
    tmp_path : Path
):
    """
    Pins the kind and the token every banned shape reports.
    """
    draft = written(f"{line}\n", tmp_path)

    assert [(found, span) for _, found, span, _ in check(draft)] == [(kind, token)]


def test_main_prints_clean_for_a_draft_with_nothing_in_it(
    capfd    : CaptureFixture[str],
    tmp_path : Path
):
    """
    Pins the zero exit and the one word a clean draft prints.
    """
    draft = written("A plain sentence.\n", tmp_path)
    assert (main([draft]), capfd.readouterr().out) == (0, "clean\n")


def test_main_prints_one_line_per_finding_and_exits_one(
    capfd    : CaptureFixture[str],
    tmp_path : Path
):
    """
    Pins the nonzero exit and the report line a finding prints.
    """
    draft = written("A note at /Users/me/x.md\n", tmp_path)
    assert (main([draft]), capfd.readouterr().out.strip()) == (
        1,
        f"{draft}:1: local-only path ('/Users/') -> A note at /Users/me/x.md"
    )


def test_main_reads_a_draft_from_standard_input(
    capfd       : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Pins that `-` reads the draft from standard input and labels it `stdin`.
    """
    monkeypatch.setattr("drafts.lint.stdin", StringIO("A footgun.\n"))
    assert (main(["-"]), capfd.readouterr().out.strip()) == (
        1, "stdin:1: banned word ('footgun') -> A footgun."
    )


def test_main_without_a_draft_returns_the_usage_status():
    """
    Pins the status a bare run returns, which is the contract its docstring
    names. The usage line it prints reaches the stream `sys` held when this
    module imported, which no capture fixture replaces.
    """
    assert main([]) == 2


def test_outside_code_drops_a_span_a_writer_never_closed():
    """
    Pins that an odd backtick leaves its tail out, since a span nobody
    closed is not prose either.
    """
    assert outside_code("A word `and an open span") == "A word"


def test_outside_links_keeps_the_words_around_a_link():
    """
    Pins that dropping a link leaves the sentence around it readable.
    """
    assert outside_links("See https://example.com/x for more") == "See for more"


def test_prose_numbers_every_line_it_blanks():
    """
    Pins that a blanked line keeps its number, so a finding on a later line
    still reports the right one.
    """
    assert list(prose("a\n```\nb\n```\nc")) == [
        (1, "a"),
        (2, ""),
        (3, ""),
        (4, ""),
        (5, "c")
    ]


def test_the_rules_report_a_mark_before_a_word():
    """
    Pins the order `banned` returns, marks first, so a report reads the same
    way every time.
    """
    assert banned("A footgun; here") == [
        ("semicolon connective", ";"),
        ("banned word", "footgun")
    ]


@mark.parametrize(
    ("first", "second", "flagged"),
    [
        param(
            "`src/tidemark/x.py`",
            "`tests/x.py`",
            ["tests/x.py"],
            id = "tests-beside-code"
        ),
        param(
            "`src/tidemark/x.py`",
            "`.claude/docs/ci.md`",
            [".claude/docs/ci.md"],
            id = "instructions-beside-code"
        ),
        param(
            "`src/tidemark/x.py`",
            "`docs/pages/index.md`",
            ["docs/pages/index.md"],
            id = "page-beside-code"
        ),
        param(
            "`tests/x.py`",
            "`.claude/docs/testing.md`",
            [],
            id = "nothing-but-support"
        ),
        param(
            "`src/tidemark/x.py`",
            "`.claude/hooks/advice.toml`",
            [],
            id = "hook-beside-code"
        ),
        param(
            "`src/tidemark/x.py`",
            "the references under `.claude/docs/`",
            [".claude/docs/"],
            id = "instruction-directory-beside-code"
        ),
        param(
            "`src/tidemark/x.py` with `tests/x.py`",
            "`src/tidemark/y.py`",
            [],
            id = "tests-named-with-code"
        ),
        param(
            "`src/tidemark/x.py`",
            "the `repo:total` task",
            [],
            id = "bullet-naming-no-path"
        )
    ]
)
def test_a_key_changes_bullet_that_only_supports_another_is_flagged(
    first    : str,
    flagged  : list[str],
    second   : str,
    tmp_path : Path
):
    """
    Pins that a Key Changes bullet naming only tests, instruction files, or
    Markdown pages is flagged beside a bullet naming code, and left alone
    where the change is itself to those files, where the bullet names code
    too, or where the path it names is a hook's code.
    """
    heading = "#" * 3
    draft   = written(
        text = f"{heading} 🗺️ Key Changes\n\n- Adds {first}\n\n- Pins {second}\n\n"
        f"---\n\n{heading} 🪢 Related Issues\n\n- Closes #1\n",
        tmp_path = tmp_path
    )

    assert [
        token for _, kind, token, _ in check(draft) if kind == "supporting bullet"
    ] == flagged


def written(text: str, tmp_path: Path) -> str:
    """
    Returns the path of a draft under `tmp_path` carrying `text`.
    """
    draft = tmp_path / "draft.md"
    draft.write_text(text, encoding="utf-8")

    return str(draft)
