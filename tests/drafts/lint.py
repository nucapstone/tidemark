"""
Pins what `drafts.lint` reports for a draft bound for GitHub, covering each
local path prefix, each banned mark and word, the spans it reads past, and
the exit status each call returns.

Most cases write a draft to a file and run `Body.checked` over it, the call
the `drafts:lint` task makes for each path, because a finding that call
drops is a sentence that reaches GitHub unchecked.
"""

from common.hooks import ROOT
from io           import StringIO
from pathlib      import Path
from pytest       import CaptureFixture, MonkeyPatch, mark, param

from drafts       import lint
from drafts.lint  import Body, Spec, Violation, main
from drafts.rules import Line

CLEARED = [
    param("The site page at docs/pages/index.md", id="tracked-docs-page"),
    param("A word like mydocs/unfiled/x", id="prefix-mid-token"),
    param("See https://example.com/docs/unfiled/x", id="link-carrying-a-prefix"),
    param("See https://example.com/a?b=1;c=2", id="link-carrying-a-semicolon"),
    param(
        "See [the docs](https://example.com/docs/unfiled/x) first",
        id = "link-address-carrying-a-prefix"
    ),
    param(
        "See [the docs](https://x.org/a;b) first",
        id = "link-address-carrying-a-semicolon"
    ),
    param("The call `a; b` runs", id="semicolon-in-a-code-span"),
    param("Align ``;`` and ``->`` tokens", id="semicolon-in-a-double-backtick-span"),
    param("The word footguns is not it", id="longer-word-holding-a-banned-one"),
    param("See <https://example.com/a;b> first", id="autolink-carrying-a-semicolon"),
    param("A plain sentence with nothing in it", id="clean-line"),
    param("word " * 200, id="long-draft-without-frontmatter")
]
FINDINGS = [
    param("A note at /Users/me/x.md", "local-only path", "/Users/", id="home-absolute"),
    param(
        "The spec at docs/unfiled/x.md",
        "local-only path",
        "docs/unfiled/",
        id = "unfiled-spec"
    ),
    param(
        "See [notes](docs/unfiled/x.md) here",
        "local-only path",
        "docs/unfiled/",
        id = "relative-link-to-a-spec"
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
    param(
        "The folder ~/Projects/x",
        "local-only path",
        "~/Projects/",
        id = "projects-folder"
    ),
    param("The global ~/.claude/x.json", "local-only path", "~/.claude/", id="global"),
    param(
        "The study at docs/papers/watson2011.pdf",
        "local-only path",
        "docs/papers/",
        id = "paper-pdf"
    ),
    param(
        "The takes at docs/boards/128.html",
        "local-only path",
        "docs/boards/",
        id = "board-page"
    ),
    param("A clause — joined", "em-dash", "—", id="em-dash"),
    param("A clause; joined", "semicolon connective", ";", id="semicolon"),
    param("It is a footgun", "banned word", "footgun", id="banned-word"),
    param("It is, namely, this", "banned word", "namely", id="banned-word-in-commas"),
    param("It is a FOOTGUN", "banned word", "footgun", id="banned-word-upper"),
    param(
        "The spec at `docs/unfiled/x.md` says so.",
        "local-only path",
        "docs/unfiled/",
        id = "backticked-path"
    ),
    param(
        "```bash\ngit x; echo — docs/class/x.md\n```",
        "local-only path",
        "docs/class/",
        id = "path-in-a-fence-clearing-its-prose"
    )
]
SPEC_CLEARED = [
    param("See **[The Site](https://tidemark.fyi/a)**.", id="bold-site-link"),
    param("Run `curl https://tidemark.fyi/a` to read it.", id="site-address-in-code"),
    param("- Items:\n\n   - A fragment\n   - Another fragment", id="nested-fragments"),
    param(
        "- Items:\n\n   - A sentence.\n   - Another sentence.",
        id = "nested-sentences"
    ),
    param(
        "- Items:\n\n   - A group:\n\n      - Inner\n\n   - A fragment",
        id = "child-leading-its-own-list"
    ),
    param("```\n" + "word " * 200 + "\n```", id="words-in-a-fence"),
    param("[^key]: " + "word " * 200, id="words-in-a-footnote-definition"),
    param(
        "A lead.\n\n### Requirements\n\n1. One\n2. Two\n3. Three",
        id = "three-requirements"
    ),
    param(
        "A lead.\n\n### Requirements\n\n"
        + "".join(f"{number}. {'word ' * 59}\n" for number in (1, 2, 3)),
        id = "words-under-requirements"
    ),
    param(
        "- Items:\n\n   - A group:\n\n      - Inner.\n\n   - A sentence.",
        id = "lead-in-child-beside-a-sentence"
    )
]
SPEC_FINDINGS = [
    param(
        "title   : A title\nstatus  : open",
        "A lead.",
        "frontmatter field",
        "status",
        id = "undeclared-field"
    ),
    param(
        "labels : [⛵ tools]",
        "A lead.",
        "unregistered label",
        "⛵ tools",
        id = "unregistered-label"
    ),
    param(
        "depends : [Gauge_Catalog]",
        "A lead.",
        "depends entry",
        "Gauge_Catalog",
        id = "slug-out-of-shape"
    ),
    param(
        "title : `x` y",
        "A lead.",
        "frontmatter",
        "found character '`' that cannot start any token",
        id = "unreadable-yaml"
    ),
    param(
        "- a list",
        "A lead.",
        "frontmatter",
        "Input should be a valid dictionary or instance of Frontmatter",
        id = "not-a-mapping"
    ),
    param(
        "title : " + "word " * 13,
        "A lead.",
        "long title",
        "13 words",
        id = "long-title"
    ),
    param("title : x", "word " * 161, "long lead", "161 words", id="long-lead"),
    param(
        "title : x",
        "A lead.\n\n### Requirements\n\n1. One\n2. Two",
        "few requirements",
        "2 requirements",
        id = "two-requirements"
    ),
    param(
        "title : x",
        "- Items\n   - a\n   - b",
        "list lead-in",
        "Items",
        id = "lead-in-without-colon"
    ),
    param(
        "title : x",
        "- Items:\n  - a",
        "list indent",
        "2 spaces",
        id = "two-space-child"
    ),
    param(
        "title : x",
        "- Items:\n   - A sentence.\n   - A fragment",
        "list period",
        "no period",
        id = "disagreeing-siblings"
    ),
    param(
        "title : x",
        "See [the site](https://tidemark.fyi/a).",
        "site link",
        "https://tidemark.fyi/a",
        id = "plain-site-link"
    ),
    param(
        "title : x",
        "See <https://tidemark.fyi/a>.",
        "site link",
        "https://tidemark.fyi/a",
        id = "site-autolink"
    )
]


def specced(body: str, tmp_path: Path, frontmatter: str = "title : x") -> str:
    """
    Writes a spec under `tmp_path` opening on `frontmatter` above `body`,
    giving its path.
    """
    return written(f"---\n{frontmatter}\n---\n\n{body}\n", tmp_path)


def test_a_candidate_beside_a_finding_still_fails_the_lint(tmp_path: Path):
    """
    Pins that a long requirement leaves the exit status at zero only where
    nothing else fired, so a banned word beside it still fails the draft.
    """
    body = "A footgun.\n\n### Requirements\n\n1. " + "word " * 61 + "\n2. Two\n3. Three"

    assert main([specced(body, tmp_path)]) == 1


@mark.parametrize("line", CLEARED)
def test_a_line_the_rules_clear_reports_nothing(line: str, tmp_path: Path):
    """
    Pins each shape that reads like a violation and is not one, a long draft
    opening on no frontmatter among them, since a pull request body is not
    held to the lead limit a spec takes.
    """
    assert Body.checked(written(f"{line}\n", tmp_path)) == []


def test_a_code_span_counts_as_one_word_of_a_title(tmp_path: Path):
    """
    Pins that a title backticking a long command still counts it as one
    word, so twelve words stay within the limit.
    """
    title = "Deny `git push --force --with-lease origin main` " + "word " * 10

    assert Body.checked(specced("A lead.", tmp_path, f"title : {title}")) == []


@mark.parametrize(("line", "kind", "token"), FINDINGS)
def test_each_violation_reports_its_kind_and_token(
    kind     : str,
    line     : str,
    token    : str,
    tmp_path : Path
):
    """
    Pins the kind and the token every banned shape reports. A local path
    still fires inside backticks and inside a fence, since both ship to
    GitHub with the text around them and the path scan reads every raw line,
    while a fence's contents reach no prose check.
    """
    findings = Body.checked(written(f"{line}\n", tmp_path))

    assert [(found.kind, found.token) for found in findings] == [(kind, token)]


def test_a_later_heading_ends_the_key_changes_section():
    """
    Pins that a heading after Key Changes closes the section, so a bullet
    naming code beneath that heading does not cause a Key Changes bullet
    naming only a test to be reported as supporting.
    """
    heading = "#" * 3

    assert Body(
        text = f"{heading} 🗺️ Key Changes\n\n- Pins `tests/x.py`\n\n"
        f"{heading} 🔭 Implementation Notes\n\n- Reads `src/tidemark/x.py`\n"
    ).supporting == []


def test_a_line_names_each_site_address_outside_bold():
    """
    Pins that a bold link clears while a plain link and a bare address on
    the same line are both named.
    """
    line = Line(
        text = (
            "**[A](https://tidemark.fyi/a)**, [b](https://tidemark.fyi/b), "
            "https://tidemark.fyi/c"
        )
    )

    assert line.unbolded == ["https://tidemark.fyi/b", "https://tidemark.fyi/c"]


def test_a_long_requirement_prints_as_a_candidate_and_passes(
    capfd    : CaptureFixture[str],
    tmp_path : Path
):
    """
    Pins that a requirement past its limit is reported and still leaves the
    lint's exit status at zero, since the reading round settles it.
    """
    body  = "A lead.\n\n### Requirements\n\n1. " + "word " * 61 + "\n2. Two\n3. Three"
    draft = specced(body, tmp_path)

    assert (main([draft]), capfd.readouterr().out.split(" -> ")[0]) == (
        0,
        f"{draft}:9: long requirement ('61 words')"
    )


def test_a_missing_draft_reports_it_as_unreadable(tmp_path: Path):
    """
    Pins that a path matching no file reports one finding naming the path
    rather than raising.
    """
    findings = Body.checked(str(tmp_path / "absent.md"))

    assert [(found.number, found.kind) for found in findings] == [(0, "unreadable")]


def test_a_posted_spec_reads_its_title_back_whatever_it_holds():
    """
    Pins that a title carrying backticks and a colon survives the
    frontmatter the hook writes for it.
    """
    spec = Spec.posted("A lead.", labels=["⛵ tooling"], title="Deny `x`: a title")

    assert (spec.fields, spec.failing) == (
        {"title": "Deny `x`: a title", "labels": ["⛵ tooling"]},
        []
    )


def test_a_reported_finding_carries_its_line_and_snippet(tmp_path: Path):
    """
    Pins every field of one finding, including the line number the sort
    reads and the snippet the report prints.
    """
    draft = written("A clean line.\nA note at /Users/me/x.md here.\n", tmp_path)

    assert Body.checked(draft) == [
        Violation(
            kind    = "local-only path",
            number  = 2,
            snippet = "A note at /Users/me/x.md here.",
            token   = "/Users/"
        )
    ]


def test_a_tilde_fence_stays_open_across_a_backtick_fence():
    """
    Pins that a fence opened on three tildes closes only on three tildes, so
    a backtick fence inside it does not close the block.
    """
    assert [line.text for _, line in Body(text="~~~\n```\nx; y\n~~~\nz").prose] == [
        "", "", "", "", "z"
    ]


def test_every_banned_word_on_one_line_is_reported(tmp_path: Path):
    """
    Pins that a line carrying two banned words reports both, since a scan
    stopping at the first leaves the second to reach GitHub.
    """
    draft = written("It says footgun and namely together.\n", tmp_path)

    assert [found.token for found in Body.checked(draft)] == ["footgun", "namely"]


def test_main_reads_a_draft_from_standard_input(
    capfd       : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Pins that `-` reads the draft from standard input and labels it `stdin`.
    """
    monkeypatch.setattr(lint, "stdin", StringIO("A footgun.\n"))
    assert (main(["-"]), capfd.readouterr().out.strip()) == (
        1, "stdin:1: banned word ('footgun') -> A footgun."
    )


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
            "`.claude/rules/kit.md`",
            [".claude/rules/kit.md"],
            id = "rules-beside-code"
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
            "the `repo:tally` task",
            [],
            id = "bullet-naming-no-path"
        ),
        param(
            "`src/tidemark/x.py`",
            "`docs/.vitepress/tests/common/paint.ts`",
            ["docs/.vitepress/tests/common/paint.ts"],
            id = "site-tests-beside-code"
        ),
        param(
            "`src/tidemark/x.py`",
            "`.claude/skills/tighten/`",
            [".claude/skills/tighten/"],
            id = "skill-directory-beside-code"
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
        found.token
        for found in Body.checked(draft)
        if found.kind == "supporting bullet"
    ] == flagged


@mark.parametrize(
    ("text", "status", "printed"),
    [
        param("A plain sentence.", 0, "clean\n", id="clean"),
        param(
            "A note at /Users/me/x.md",
            1,
            "{draft}:1: local-only path ('/Users/') -> A note at /Users/me/x.md\n",
            id = "one-finding"
        )
    ]
)
def test_main_prints_each_finding_or_clean_beside_its_exit_status(
    capfd    : CaptureFixture[str],
    printed  : str,
    status   : int,
    text     : str,
    tmp_path : Path
):
    """
    Pins the report line each finding prints, or the one word a clean draft
    prints, beside the exit status, zero for a clean draft and one for a
    draft with a finding.
    """
    draft = written(f"{text}\n", tmp_path)

    assert (main([draft]), capfd.readouterr().out) == (
        status,
        printed.format(draft=draft)
    )


def test_main_without_a_draft_prints_the_usage_and_returns_two(
    monkeypatch: MonkeyPatch
):
    """
    Pins the status a bare call returns and the usage line it prints to the
    error stream.
    """
    usage = StringIO()
    monkeypatch.setattr(lint, "stderr", usage)

    assert (main([]), usage.getvalue()) == (
        2, "usage: lint.py <draft.md|-> [<draft.md> ...]\n"
    )


def test_outside_code_drops_a_span_a_writer_never_closed():
    """
    Pins that an odd backtick leaves its tail out, since a span nobody
    closed is not prose either.
    """
    assert Line(text="A word `and an open span").outside_code.text == "A word"


@mark.parametrize(("frontmatter", "body", "kind", "token"), SPEC_FINDINGS)
def test_each_spec_fault_reports_its_kind_and_token(
    body        : str,
    frontmatter : str,
    kind        : str,
    token       : str,
    tmp_path    : Path
):
    """
    Pins the kind and the token every check a spec takes reports.
    """
    findings = Body.checked(specced(body, tmp_path, frontmatter))

    assert [(found.kind, found.token) for found in findings] == [(kind, token)]


@mark.parametrize("body", SPEC_CLEARED)
def test_a_spec_shape_the_rules_allow_reports_nothing(body: str, tmp_path: Path):
    """
    Pins each shape a spec may take that reads like a fault and is not one.
    """
    assert Body.checked(specced(body, tmp_path)) == []


@mark.parametrize(
    ("words", "flagged"),
    [param(160, False, id="at"), param(161, True, id="past")]
)
def test_the_lead_holds_at_its_limit_and_fails_past_it(
    flagged  : bool,
    tmp_path : Path,
    words    : int
):
    """
    Pins that the lead fails only past its declared limit, named at the line
    on which its words exceed the limit.
    """
    body = "word " * 100 + "\n\n" + "word " * (words - 100)

    assert Body.checked(specced(body, tmp_path)) == (
        [
            Violation(
                kind    = "long lead",
                number  = 7,
                snippet = ("word " * 61).strip(),
                token   = f"{words} words"
            )
        ]
        if flagged
        else []
    )


def test_outside_links_keeps_the_words_around_a_link():
    """
    Pins that dropping a link leaves the sentence around it readable.
    """
    assert Line(
        text = "See https://example.com/x for more"
    ).outside_links.text == "See for more"


def test_prose_numbers_every_line_it_blanks():
    """
    Pins that a blanked line keeps its number, so a finding on a later line
    still reports the right one.
    """
    assert [(number, line.text) for number, line in Body(
        text = "a\n```\nb\n```\nc"
    ).prose] == [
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
    assert Line(text="A footgun; here").banned == [
        ("semicolon connective", ";"),
        ("banned word", "footgun")
    ]


@mark.parametrize(
    "path",
    [
        param(".claude/skills/file/bump.md", id="issue"),
        param(".claude/skills/deliver/bump.md", id="pull-request")
    ]
)
def test_each_weekly_bump_body_passes_every_check_once_its_version_is_filled(
    path     : str,
    tmp_path : Path
):
    """
    Pins that each fixed body the bump takes, the issue `/file` files and
    the pull request `/deliver` opens, with every `<version>` it holds set
    to one version, passes every check the lint holds it to, the issue as a
    spec and the pull request as a body.
    """
    body   = (ROOT / path).read_text(encoding="utf-8")
    filled = tmp_path / "bump.md"
    filled.write_text(body.replace("<version>", "0.5.0"), encoding="utf-8")

    assert (
        "<version>" in body,
        [violation for violation in Body.checked(
            str(filled)
        ) if not violation.candidate]
    ) == (
        True,
        []
    )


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


@mark.parametrize(
    ("frontmatter", "number", "kind"),
    [
        param(
            "title  : x\nstatus : open",
            3,
            "frontmatter field",
            id = "undeclared-field"
        ),
        param("depends : []\ntitle : `x` y", 3, "frontmatter", id="unreadable-yaml")
    ]
)
def test_a_frontmatter_fault_names_the_line_it_sits_on(
    frontmatter : str,
    kind        : str,
    number      : int,
    tmp_path    : Path
):
    """
    Pins that a fault in the frontmatter names the line of the field it sits
    in, the line a reader fixes.
    """
    findings = Body.checked(specced("A lead.", tmp_path, frontmatter))

    assert [(found.number, found.kind) for found in findings] == [(number, kind)]


@mark.parametrize(
    ("words", "tokens"),
    [param(60, [], id="at"), param(61, ["61 words"], id="past")]
)
def test_a_requirement_holds_at_its_limit_and_is_a_candidate_past_it(
    tmp_path : Path,
    tokens   : list[str],
    words    : int
):
    """
    Pins that a numbered requirement is reported only past its limit, and
    then as a candidate.
    """
    body  = "A lead.\n\n### Requirements\n\n1. " + "word " * words + "\n2. b\n3. c"
    found = Body.checked(specced(body, tmp_path))

    assert [(violation.token, violation.candidate) for violation in found] == [
        (token, True) for token in tokens
    ]


def written(text: str, tmp_path: Path) -> str:
    """
    Writes a draft carrying `text` under `tmp_path` and names its path.
    """
    draft = tmp_path / "draft.md"
    draft.write_text(text, encoding="utf-8")

    return str(draft)
