"""
Pins that the label check can still fail, running it over a scratch copy of
the files it reads with one file altered.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.repo.labels import LabelCheck


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check       = LabelCheck,
                message     = "release.yml names labels the registry lacks: 🦈 shark",
                path        = ".github/release.yml",
                pattern     = r"        - \S+ \w+\n",
                replacement = "        - 🦈 shark\n"
            ),
            id = "labels-undeclared"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "registry labels in no release.yml category: 🌗 analysis",
                path        = ".github/release.yml",
                pattern     = r"        - 🌗 analysis\n",
                replacement = ""
            ),
            id = "labels-uncategorized"
        ),
        param(
            Altered(
                check   = LabelCheck,
                message = "labels in more than one release.yml category: 🌗 analysis",
                path    = ".github/release.yml",
                pattern = r"        - ⛵ tooling\n",
                replacement = "        - ⛵ tooling\n        - 🌗 analysis\n"
            ),
            id = "labels-two-categories"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "color: String should match pattern",
                path        = ".github/labels.toml",
                pattern     = r'color       = "e8c840"',
                replacement = 'color       = "orange"'
            ),
            id = "labels-color-malformed"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "color: String should match pattern",
                path        = ".github/labels.toml",
                pattern     = r'color       = "e8c840"',
                replacement = 'color       = "E8C840"'
            ),
            id = "labels-color-uppercase"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "emoji: Extra inputs are not permitted",
                path        = ".github/labels.toml",
                pattern     = r"\[\[labels\]\]\n",
                replacement = '[[labels]]\nemoji       = "wrong"\n'
            ),
            id = "labels-row-extra"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "description: Field required",
                path        = ".github/labels.toml",
                pattern     = r'description = "Matchup[^\n]*\n',
                replacement = ""
            ),
            id = "labels-row-incomplete"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "stray: Extra inputs are not permitted",
                path        = ".github/labels.toml",
                pattern     = r"\[\[labels\]\]\n",
                replacement = 'stray       = "x"\n[[labels]]\n'
            ),
            id = "labels-file-extra"
        ),
        param(
            Altered(
                check   = LabelCheck,
                message = "labels the registry declares more than once: 🌗 analysis",
                path    = ".github/labels.toml",
                pattern = r'name        = "🦞 bug"',
                replacement = 'name        = "🌗 analysis"'
            ),
            id = "labels-name-shared"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "label colors shared by more than one label: e8c840",
                path        = ".github/labels.toml",
                pattern     = r'color       = "e8876f"',
                replacement = 'color       = "e8c840"'
            ),
            id = "labels-color-shared"
        ),
        param(
            Altered(
                check       = LabelCheck,
                message     = "label colors the palette lacks: #c08598",
                path        = ".github/labels.toml",
                pattern     = r'color       = "c08597"',
                replacement = 'color       = "c08598"'
            ),
            id = "labels-color-off-palette"
        ),
        param(
            Altered(
                check   = LabelCheck,
                message = "hues the palette keeps for a label that no label wears: "
                "titan-white",
                path        = ".github/labels.toml",
                pattern     = r'color       = "e6e6ff"',
                replacement = 'color       = "535353"'
            ),
            id = "labels-hue-unworn"
        )
    ]
)
def test_drift_fails_the_label_check(altered: Altered, audited: Copy):
    """
    Asserts that each edit to the label registry or to the release-notes
    categories makes the label check report the message the case names.
    """
    assert altered.message in altered.reported(audited)


def test_the_label_check_names_every_malformed_row(audited: Copy):
    """
    Asserts that one call of the label check names every row that fails the
    parse, so a second malformed color is not hidden behind the first.
    """
    audited.drift(".github/labels.toml", r'"e8c840"', '"orange"')
    audited.drift(".github/labels.toml", r'"e8876f"', '"E8876F"')

    assert audited.scanned(LabelCheck).count("color: String should match pattern") == 2
