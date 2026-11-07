"""
Pins the caption `docs:render` writes beneath each embedding of a committed
drawing drawn from data, read from the keys `mise draw` writes onto the
drawing.
"""

from pathlib import Path
from pytest  import MonkeyPatch, mark, param

from tidemark.site.citations.schemas import Bibliography
from tidemark.site.docs.captions     import Caption


def test_a_caption_lists_each_product_by_its_marker_ahead_of_its_short_name(
    references: Bibliography
):
    """
    Asserts that each region a caption writes is named for its drawing and
    holds the label over a list of each product it cites, in order, as its
    marker ahead of its short name.
    """
    caption  = Caption(cited=("statcan2021", "census2024"), drawing="network_cycle")
    [region] = caption.regions(references)

    assert (region.name, region.rendered()) == (
        "caption-network_cycle",
        "Data from\n\n"
        "- [^statcan2021] Statistics Canada\n"
        "- [^census2024] U.S. Census Bureau"
    )


@mark.parametrize(
    ("drawing", "pages"),
    [
        param(
            "network_map",
            ["docs/classroom/documents/eda.md", "docs/pages/methods/schedule.md"],
            id = "map"
        ),
        param("network_cycle", ["docs/pages/index.md"], id="cycle"),
        param("unembedded", [], id="unembedded")
    ]
)
def test_a_caption_stands_beneath_each_tracked_page_embedding_its_drawing(
    drawing : str,
    pages   : list[str]
):
    """
    Asserts that a drawing's caption is written onto every tracked page
    embedding it and onto no other.
    """
    assert Caption(cited=(), drawing=drawing).embedding == list(map(Path, pages))


def test_a_drawing_takes_a_caption_only_where_it_names_the_data_it_is_drawn_from(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that each committed drawing carrying a `data-cites` attribute
    takes a caption citing its keys in the order the drawing names them, and
    that one carrying none takes no caption.
    """
    (tmp_path / "map.svg").write_text('<svg data-cites="b a"/>', encoding="utf-8")
    (tmp_path / "sum.svg").write_text("<svg/>", encoding="utf-8")
    monkeypatch.setattr(Caption, "folder", tmp_path)

    assert Caption.committed() == [Caption(cited=("b", "a"), drawing="map")]


def test_every_committed_caption_cites_a_data_product_the_bibliography_holds(
    references: Bibliography
):
    """
    Asserts that each key a committed drawing cites names a data product
    `docs/references.bib` holds, and that at least one drawing cites one.
    """
    cited = {*caption.cited for caption in Caption.committed()}

    assert cited and cited <= set(references.datasets)
