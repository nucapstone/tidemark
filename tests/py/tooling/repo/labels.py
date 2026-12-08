"""
Pins that the label check names every row of the registry that fails the
parse in one call, running it over a scratch copy of the files it reads.
"""

from common.audit import Copy

from tidemark.tooling.repo.labels import LabelCheck


def test_the_label_check_names_every_malformed_row(audited: Copy):
    """
    Asserts that one call of the label check names every row that fails the
    parse, so a second malformed color is not hidden behind the first.
    """
    audited.drift(".github/settings.toml", r'"e8c840"', '"orange"')
    audited.drift(".github/settings.toml", r'"e8876f"', '"E8876F"')

    assert audited.scanned(LabelCheck).count("color: String should match pattern") == 2
