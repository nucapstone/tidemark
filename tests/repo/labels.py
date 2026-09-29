"""
Pins that the label check can still fail, running it over a scratch copy of
the files it reads with one file altered.
"""

from common.audit import Copy
from pytest       import mark, param

from tidemark.repo.labels import LabelCheck


@mark.parametrize(
    "path, pattern, replacement, message",
    [
        param(
            ".github/release.yml",
            r"        - \S+ \w+\n",
            "        - 🦈 shark\n",
            "release.yml names labels the registry lacks: 🦈 shark",
            id = "labels-undeclared"
        ),
        param(
            ".github/release.yml",
            r"        - 🌗 analysis\n",
            "",
            "registry labels in no release.yml category: 🌗 analysis",
            id = "labels-uncategorized"
        ),
        param(
            ".github/release.yml",
            r"        - ⛵ tooling\n",
            "        - ⛵ tooling\n        - 🌗 analysis\n",
            "labels in more than one release.yml category: 🌗 analysis",
            id = "labels-two-categories"
        ),
        param(
            ".github/labels.toml",
            r'color       = "e8c840"',
            'color       = "orange"',
            "color: String should match pattern",
            id = "labels-color-malformed"
        ),
        param(
            ".github/labels.toml",
            r'color       = "e8c840"',
            'color       = "E8C840"',
            "color: String should match pattern",
            id = "labels-color-uppercase"
        ),
        param(
            ".github/labels.toml",
            r"\[\[labels\]\]\n",
            '[[labels]]\nemoji       = "wrong"\n',
            "emoji: Extra inputs are not permitted",
            id = "labels-row-extra"
        ),
        param(
            ".github/labels.toml",
            r'description = "Matchup[^\n]*\n',
            "",
            "description: Field required",
            id = "labels-row-incomplete"
        ),
        param(
            ".github/labels.toml",
            r"\[\[labels\]\]\n",
            'stray       = "x"\n[[labels]]\n',
            "stray: Extra inputs are not permitted",
            id = "labels-file-extra"
        ),
        param(
            ".github/labels.toml",
            r'name        = "🦞 bug"',
            'name        = "🌗 analysis"',
            "labels the registry declares more than once: 🌗 analysis",
            id = "labels-name-shared"
        ),
        param(
            ".github/labels.toml",
            r'color       = "e8876f"',
            'color       = "e8c840"',
            "label colors shared by more than one label: e8c840",
            id = "labels-color-shared"
        ),
        param(
            ".github/labels.toml",
            r'color       = "c08597"',
            'color       = "c08598"',
            "label colors the palette lacks: #c08598",
            id = "labels-color-off-palette"
        ),
        param(
            ".github/labels.toml",
            r'color       = "e6e6ff"',
            'color       = "535353"',
            "hues the palette keeps for a label that no label wears: titan-white",
            id = "labels-hue-unworn"
        )
    ]
)
def test_drift_fails_the_label_check(
    audited     : Copy,
    message     : str,
    path        : str,
    pattern     : str,
    replacement : str
):
    """
    Asserts that each edit to the label registry or to the release-notes
    categories makes the label check report the message the case names.
    """
    audited.drift(path, pattern, replacement)

    assert message in audited.scanned(LabelCheck)


def test_the_label_check_names_every_malformed_row(audited: Copy):
    """
    Asserts that one call of the label check names every row that fails the
    parse, so a second malformed color is not hidden behind the first.
    """
    audited.drift(".github/labels.toml", r'"e8c840"', '"orange"')
    audited.drift(".github/labels.toml", r'"e8876f"', '"E8876F"')

    assert audited.scanned(LabelCheck).count("color: String should match pattern") == 2
