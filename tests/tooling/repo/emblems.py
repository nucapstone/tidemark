"""
Pins that the mark check names a drawing no mark describes and a mark no
file holds, running it over a scratch copy of the files it reads.
"""

from common.audit import Copy

from tidemark.tooling.repo.emblems import EmblemCheck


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
