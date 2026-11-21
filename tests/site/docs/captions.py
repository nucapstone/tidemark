"""
Pins the caption `docs:render` writes beneath each embedding of a committed
drawing drawn from data, read from the keys `mise draw` writes onto the
drawing.
"""

from pathlib import Path
from pytest  import MonkeyPatch, mark, param

from tidemark.site.citations.schemas import Bibliography
from tidemark.site.docs.captions     import Caption

pytestmark = mark.reads(lists=["**/*.md"])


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
    ("sealed", "closing"),
    [
        param(
            ("ryan2009", "statcan2021"),
            "\n\n[Credits ↓](/data/index.md#statcan2021)",
            id = "first-sealed"
        ),
        param((), "", id="none-sealed")
    ]
)
def test_a_caption_ends_on_a_link_to_the_first_seal_it_cites(
    closing    : str,
    references : Bibliography,
    sealed     : tuple[str, ...]
):
    """
    Asserts that a caption citing a sealed product ends on a link to the
    seal of the first such product in the caption's own order, and that one
    citing none ends on its list.
    """
    caption = Caption(
        cited   = ("census2024", "statcan2021", "ryan2009"),
        drawing = "network_cycle"
    )

    assert caption.written(references, sealed) == (
        "Data from\n\n"
        "- [^census2024] U.S. Census Bureau\n"
        "- [^statcan2021] Statistics Canada\n"
        f"- [^ryan2009] GMRT{closing}"
    )


@mark.parametrize(
    ("drawing", "linked"),
    [
        param("network_map", [False, True], id="map"),
        param("network_cycle", [True], id="cycle")
    ]
)
def test_a_caption_links_to_a_seal_only_on_a_page_the_site_sets(
    drawing    : str,
    linked     : list[bool],
    references : Bibliography
):
    """
    Asserts that a caption ends on its link to a seal on each page the site
    sets and on no other tracked page embedding its drawing.
    """
    caption = Caption(cited=("statcan2021",), drawing=drawing)
    regions = caption.regions(references, ["statcan2021"])

    assert ["Credits" in region.rendered() for region in regions] == linked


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
