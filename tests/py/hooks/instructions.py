"""
Pins how the instruction files reach a session, meaning that each fits the
limit on a file loaded on demand, that no import loads one at launch, and
that each prohibition of the two style files stays loaded in every session.
"""

from common.hooks import ROOT, frontmatter
from operator     import attrgetter
from pathlib      import Path
from pytest       import mark
from re           import MULTILINE, search

CLAUDE   = ROOT / ".claude" / "CLAUDE.md"
RULES    = sorted((ROOT / ".claude" / "rules").glob("*.md"))
GOVERNED = {
    "claude-code"   : ["**/.claude/**", "**/tests/py/hooks/**"],
    "code-comments" : [
        "**/*.py", "**/*.ts", "**/*.tsx", "**/*.vue", "**/.github/**/*.yaml",
        "**/.github/**/*.yml", "**/.gitignore", "**/.mise/**", "**/pyproject.toml"
    ],
    "kit"           : [
        "**/docs/kit/**", "**/docs/.vitepress/theme/components/**",
        "**/docs/.vitepress/theme/shared/**"
    ],
    "writing-style" : ["**/*.md", "**/.claude/hooks/advice.toml"]
}
LOADED = mark.parametrize("path", [CLAUDE, *RULES], ids=attrgetter("stem"))


@LOADED
def test_each_file_fits_what_claude_code_reads_of_it(path: Path):
    """
    Pins the 40,000 characters Claude Code reads of a file it loads on
    demand.
    """
    assert len(path.read_text(encoding="utf-8")) < 40_000


@LOADED
def test_no_file_imports_another_at_launch(path: Path):
    """
    Pins that no line opens on an `@` import, which expands at launch and
    defeats a rules file's `paths`.
    """
    assert search(r"^@\S", path.read_text(encoding="utf-8"), MULTILINE) is None


@mark.parametrize("path", RULES, ids=attrgetter("stem"))
def test_each_rules_file_loads_once_a_session_reaches_a_file_it_governs(path: Path):
    """
    Pins that every rules file names the paths it governs, where a file
    naming none would load into every session.
    """
    assert frontmatter(path)["paths"]


@mark.parametrize(
    "duty",
    [
        "engineer would say it aloud", "opens on its subject", "anthropomorphize",
        "American spelling", "made-up verb", "`footgun`",
        "em-dash", "semicolon", "`namely`",
        "Serial comma", "comma splice", "pseudo-header",
        "`(*italic*)`", "No count", "no date",
        "Only what the code does", "credits no build", "*refine*",
        "Backticks", "`$...$`", "title case",
        "Numbered lists", "hard line wrap", '*"honest"*',
        "instruction file opens", "first person plural",
        "`tidemark.fyi`", "`src/tidemark/site/citations/tables/references.bib`",
        "one owner", "Auditing the Instruction Files",
        "Lead with the answer", "decision-deferral",
        "A number carries", "modal opens alone",
        "docstring on every module", "`Returns`",
        "`Examples`", "logic rather than motivation",
        "`#` comment", "rich formatting",
        "zero comments", "No step reads a file again"
    ]
)
def test_each_prohibition_and_duty_stays_loaded_in_every_session(duty: str):
    """
    Pins each one-line bullet `.claude/CLAUDE.md` keeps for the two style
    files that load only once a session reaches a file they govern.
    """
    assert duty in CLAUDE.read_text(encoding="utf-8")


def test_each_rules_file_governs_exactly_the_paths_it_names():
    """
    Pins the paths each rules file loads on, so a pattern dropped or added
    changes which sessions receive the file.
    """
    assert {path.stem: frontmatter(path)["paths"] for path in RULES} == GOVERNED
