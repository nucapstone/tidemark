"""
Pins that the mark check can still fail, running it over a scratch copy
of the marks with one of them altered, and that it passes the marks the
repository carries.
"""

from common.audit import Altered, Copy
from pytest       import mark, param

from tidemark.repo.emblems import EmblemCheck


@mark.parametrize(
    "altered",
    [
        param(
            Altered(
                check   = EmblemCheck,
                message = "set #5069ad and #7c91c4 where the palette names "
                "#5069ad and #8792ac",
                path        = "docs/assets/title.svg",
                pattern     = r"#8792ac",
                replacement = "#7c91c4"
            ),
            id = "emblems-fill-drifted"
        ),
        param(
            Altered(
                check   = EmblemCheck,
                message = "the mark's fills set #5069ad where the palette names "
                "#5069ad and #8792ac",
                path        = "docs/assets/title.svg",
                pattern     = r"\.w\{fill:#8792ac\}",
                replacement = ".w{fill:#5069ad}"
            ),
            id = "emblems-fill-missing"
        ),
        param(
            Altered(
                check       = EmblemCheck,
                message     = "the mark's fills set #5069adcc",
                path        = "docs/public/favicon.svg",
                pattern     = r"#5069ad",
                replacement = "#5069adcc"
            ),
            id = "emblems-fill-with-alpha"
        ),
        param(
            Altered(
                check       = EmblemCheck,
                message     = "the mark's fills set #5069AD",
                path        = "docs/public/favicon.svg",
                pattern     = r"#5069ad",
                replacement = "#5069AD"
            ),
            id = "emblems-fill-in-capitals"
        ),
        param(
            Altered(
                check       = EmblemCheck,
                message     = "the mark's fills set #56a",
                path        = "docs/public/favicon.svg",
                pattern     = r"#5069ad",
                replacement = "#56a"
            ),
            id = "emblems-fill-shorthand"
        )
    ]
)
def test_drift_fails_the_emblem_check(altered: Altered, audited: Copy):
    """
    Asserts that each edit to a mark's fills makes the mark check report the
    message the case names.
    """
    assert altered.message in altered.reported(audited)


def test_the_emblem_check_names_a_drawing_the_palette_declares_no_mark_for(
    audited: Copy
):
    """
    Asserts that a drawing at the top of `docs/public/` no mark describes is
    reported, since its fills would otherwise go unread.
    """
    (audited.root / "docs/public/wordmark.svg").write_text("<svg/>", encoding="utf-8")

    assert "declares no mark for: docs/public/wordmark.svg" in audited.scanned(
        EmblemCheck
    )


def test_the_emblem_check_names_a_mark_no_file_holds(audited: Copy):
    """
    Asserts that a mark the palette declares whose file is gone is reported
    rather than passed over.
    """
    (audited.root / "docs/public/favicon.svg").unlink()

    assert "declares a mark no file holds" in audited.scanned(EmblemCheck)


def test_the_emblem_check_passes_the_repository_marks(audited: Copy):
    """
    Asserts that the marks the repository carries set exactly the colors the
    palette names for each, the badge glyphs beneath `docs/assets/` aside.
    """
    assert audited.scanned(EmblemCheck) == ""
