"""
Tests `tidemark.site.citations.licenses`, covering what the declaration
writes for each asset, the wheel's license expression, each source a release
asset refuses, and the shipped declaration's facts about each tar and the
site.
"""

from pathlib  import Path
from pydantic import ValidationError
from pytest   import Config, Subtests, fixture, mark, param, raises
from re       import M, findall, search

from tidemark.site.citations.licenses  import Family, Holder, License, Licensing
from tidemark.site.citations.schemas   import Bibliography
from tidemark.sources.storage.releases import Pack, Release
from tidemark.sources.swot.aviso       import AvisoSubset

TEXT = """[licenses.MIT]
asks           = "Keep the notice."
assets         = ["site.tar"]
files          = ["src/**/*.py", "docs/**"]
name           = "MIT License"
redistribution = "Permitted."
scope          = "the code"
text           = ["LICENSE.md"]

[licenses.BY]
address        = "https://example.org/by"
asks           = "Credit the creator."
assets         = ["site.tar", "a.tar"]
files          = ["data/*.svg"]
name           = "Attribution"
redistribution = "Permitted."
scope          = "the drawing"

[sources.usgs1994]
acknowledgment = "Credit: USGS."
assets         = ["a.tar"]
kind           = "Gauges"
name           = "USGS"
producer       = "USGS makes them."
provides       = "Water levels"
quoted         = ["Public domain."]
redistribution = "Permitted."
short          = "USGS"
terms          = "https://example.org/usgs"

[sources.aviso2024]
acknowledgment = "Credit: AVISO."
assets         = ["site.tar"]
kind           = "Satellites"
name           = "AVISO"
producer       = "AVISO makes them."
provides       = "Heights"
redistribution = "Permitted."
short          = "AVISO"
terms          = "https://example.org/aviso"

[sources.aviso2024.seal]
changed = "AVISO."
license = "AVISO License"
rim     = "AVISO"
term    = "§3.1 Attribution"
version = "1.0"

[sources.coops2026]
assets         = ["site.tar"]
files          = ["table.parquet"]
kind           = "Gauges"
name           = "Unknown"
producer       = "Someone makes them."
provides       = "Water levels"
redistribution = "Not established."
short          = "Unknown"
"""


@fixture
def declared(tmp_path: Path) -> Licensing:
    """
    Reads a small declaration from `tmp_path`, beside the license text it
    names.

    Returns:
        That declaration.
    """
    (tmp_path / "LICENSE.md").write_text("MIT License\n\nThe permission.\n")
    (tmp_path / Licensing.file).parent.mkdir(parents=True)
    (tmp_path / Licensing.file).write_text(TEXT)

    return Licensing.read(tmp_path)


@fixture
def shipped(references: Bibliography) -> Licensing:
    """
    Reads the declaration the repository ships.

    Returns:
        That declaration.
    """
    return Licensing.shipped()


def test_a_file_or_an_asset_under_no_established_entry_is_lacking(declared: Licensing):
    """
    Asserts that `lacking` names a file and an asset no entry covers, and
    one only a source with no terms covers, while a covered pair passes.
    """
    assert declared.lacking(
        assets = ["a.tar", "b.tar"],
        files  = ["src/a.py", "other.bin", "table.parquet"]
    ) == ["other.bin", "table.parquet", "b.tar"]


@mark.parametrize(
    ("path", "covered"),
    [
        param("src/a/b.py", True, id="nested"),
        param("src/a/b.js", False, id="other-suffix"),
        param("docs/a/b.svg", True, id="whole-folder"),
        param("data/a/b.svg", False, id="one-level-pattern")
    ]
)
def test_a_pattern_reaches_the_paths_it_globs(
    covered  : bool,
    declared : Licensing,
    path     : str
):
    """
    Asserts that `covers` matches a path against the whole of each pattern.
    """
    assert declared.licenses["MIT"].covers(path) is covered


def test_a_font_license_sets_each_family_s_line_above_one_body(tmp_path: Path):
    """
    Asserts that a license with families sets each copyright line ahead of
    one body, its opening copyright line taken off.
    """
    (tmp_path / "a").mkdir()
    (tmp_path / "a" / "OFL.txt").write_text("Copyright A\nBody\n")

    fonts = License(
        asks     = "Keep it.",
        families = (
            Family(copyright="Copyright A", family="A"),
            Family(copyright="Copyright B", family="B")
        ),
        name           = "OFL",
        redistribution = "",
        scope          = "fonts",
        text           = ("*/OFL.txt",)
    )

    assert fonts.notice(tmp_path) == [
        "The OFL covers fonts. Keep it.", "Copyright A",
        "Copyright B", "```text\nBody\n```"
    ]


@mark.parametrize(
    ("address", "text", "expected"),
    [
        param(
            None,
            ("LICENSE.md",),
            [
                "The MIT covers the code. Keep it.", "The permission.",
                "- `a`, `b`: Copyright A Copyright B\n- `c`\n- `e`, `d.sh`: Copyright D"
            ],
            id = "full-text"
        ),
        param(
            "https://example.org",
            (),
            [
                "The MIT, <https://example.org>, covers the code. Keep it.",
                "- `a`, `b`: Copyright A Copyright B\n- `c`\n- `e`, `d.sh`: Copyright D"
            ],
            id = "address"
        )
    ]
)
def test_a_license_lists_each_package_it_holds_last(
    address  : str | None,
    expected : list[str],
    text     : tuple[str, ...],
    tmp_path : Path
):
    """
    Asserts that a license holding packages closes its notice on a line
    for each holder, naming every package and then every file ahead of any
    copyright lines.
    """
    (tmp_path / "LICENSE.md").write_text("The permission.\n")

    held = License(
        address = address,
        asks    = "Keep it.",
        holders = (
            Holder(copyrights=("Copyright A", "Copyright B"), packages=("a", "b")),
            Holder(packages=("c",)),
            Holder(copyrights=("Copyright D",), files=("d.sh",), packages=("e",))
        ),
        name           = "MIT",
        redistribution = "",
        scope          = "the code",
        text           = text
    )

    assert held.notice(tmp_path) == expected


def test_a_holder_naming_neither_a_package_nor_a_file_is_refused():
    """
    Asserts that a holder naming no package and no file fails to validate.
    """
    with raises(ValidationError, match="neither a package nor a file"):
        Holder(copyrights=("Copyright A",))


def test_a_holder_of_embedded_lines_stays_out_of_the_record_the_audit_compares(
    shipped: Licensing
):
    """
    Asserts that a package maps to the lines of its license text alone, so a
    package whose files hold further lines still matches `bundled.json`.
    """
    assert shipped.packaged["katex"] == [
        "MIT", "Copyright (c) 2013-2020 Khan Academy and other contributors"
    ]
    assert shipped.packaged["culori"] == ["MIT", "Copyright (c) 2018 Dan Burzo"]


def test_a_license_holding_neither_a_text_nor_an_address_is_refused():
    """
    Asserts that a license naming neither where its text sits nor its
    address fails to validate.
    """
    with raises(ValidationError, match="neither a text nor an address"):
        License(
            asks           = "",
            name           = "None",
            redistribution = "",
            scope          = ""
        )


@mark.parametrize(
    "key",
    [param("CC-BY-4.0", id="license"), param("ryan2009", id="source")]
)
def test_the_terrain_grid_falls_under_gmrt_rather_than_the_code(
    key     : str,
    shipped : Licensing
):
    """
    Asserts that the steps the site's terrain draws from fall under GMRT's
    terms, and under no pattern of the license covering the code.
    """
    grid = "docs/.vitepress/lib/shared/terrain/grid.json"

    assert {**shipped.licenses, **shipped.sources}[key].covers(grid)
    assert not shipped.licenses[shipped.code].covers(grid)


@mark.parametrize(
    ("key", "rendered"),
    [
        param("ODbL-1.0", "example.json", id="example-license"),
        param("osm2026", "example.json", id="example-coastline"),
        param("swot2025", "example.json", id="example-swot"),
        param("swot2025", "schedule.json", id="schedule-swot")
    ]
)
def test_a_rendered_document_falls_under_the_terms_of_the_table_it_copies(
    key      : str,
    rendered : str,
    shipped  : Licensing
):
    """
    Asserts that a document `docs:render` writes from a table falls under
    the terms of that table's data.
    """
    assert {**shipped.licenses, **shipped.sources}[key].covers(
        f"docs/.vitepress/lib/rendered/{rendered}"
    )


@mark.parametrize(
    "drawing",
    [
        param("docs/assets/reel.gif", id="reel"),
        param("docs/pages/figures/network_cycle.svg", id="cycle")
    ]
)
@mark.parametrize("key", ["CC-BY-4.0", "ryan2009"])
def test_a_drawing_of_the_terrain_falls_under_gmrt(
    drawing : str,
    key     : str,
    shipped : Licensing
):
    """
    Asserts that a drawing tracing the terrain falls under GMRT's terms and
    under the license they name.
    """
    assert {**shipped.licenses, **shipped.sources}[key].covers(drawing)


@mark.parametrize(
    "folder",
    [
        "docs/.vitepress/lib/config", "docs/.vitepress/lib/glossary",
        "docs/.vitepress/lib/markdown", "docs/.vitepress/lib/shared",
        "docs/.vitepress/theme", "docs/kit"
    ]
)
def test_a_data_file_among_the_sites_code_falls_under_no_license(
    folder  : str,
    shipped : Licensing
):
    """
    Asserts that the license covering the site's code reaches a file of a
    kind that code takes, and no other file in the same folder.
    """
    assert shipped.lacking(assets=[], files=[f"{folder}/gulf.csv"]) == [
        f"{folder}/gulf.csv"
    ]
    assert shipped.lacking(assets=[], files=[f"{folder}/a/b.ts"]) == []


def test_a_license_keeps_its_text_or_its_address(declared: Licensing, tmp_path: Path):
    """
    Asserts that a license with no address keeps its full text, whereas one
    with an address keeps the address alone.
    """
    assert declared.licenses["MIT"].notice(tmp_path) == [
        "The MIT License covers the code. Keep the notice.",
        "MIT License\n\nThe permission."
    ]
    assert declared.licenses["BY"].notice(tmp_path) == [
        "The Attribution, <https://example.org/by>, covers the drawing. "
        "Credit the creator."
    ]


def test_a_license_over_font_families_closes_on_each_package_it_holds(tmp_path: Path):
    """
    Asserts that a license listing families keeps each family's line above
    the one body, with each package it holds after that body.
    """
    (tmp_path / "OFL.txt").write_text("Copyright A\nThe body.\n")

    held = License(
        asks           = "Keep it.",
        families       = (Family(copyright="Copyright A", family="A"),),
        holders        = (Holder(copyrights=("Copyright B",), packages=("b",)),),
        name           = "OFL",
        redistribution = "",
        scope          = "the faces",
        text           = ("OFL.txt",)
    )

    assert held.notice(tmp_path) == [
        "The OFL covers the faces. Keep it.", "Copyright A",
        "```text\nThe body.\n```", "- `b`: Copyright B"
    ]


def test_a_seal_naming_its_doi_as_an_address_is_refused(tmp_path: Path):
    """
    Asserts that a seal whose DOI is written as a `doi.org` address rather
    than as the DOI alone fails the declaration's validation.
    """
    (tmp_path / "LICENSE.md").write_text("MIT License\n\nThe permission.\n")
    (tmp_path / Licensing.file).parent.mkdir(parents=True)
    (tmp_path / Licensing.file).write_text(
        TEXT.replace(
            'rim     = "AVISO"',
            'doi     = "https://doi.org/10.1594/IEDA/100001"\nrim     = "AVISO"'
        )
    )

    with raises(ValidationError, match="seal.doi"):
        Licensing.read(tmp_path)


def test_a_seal_quoting_a_change_its_notice_never_states_is_refused(tmp_path: Path):
    """
    Asserts that a seal whose change neither the acknowledgment nor the
    modifications state word for word fails the declaration's validation.
    """
    (tmp_path / "LICENSE.md").write_text("MIT License\n\nThe permission.\n")
    (tmp_path / Licensing.file).parent.mkdir(parents=True)
    (
        tmp_path / Licensing.file
    ).write_text(TEXT.replace('changed = "AVISO."', 'changed = "Reworded."'))

    with raises(
        ValidationError,
        match = "AVISO's seal quotes a change its notice never states"
    ):
        Licensing.read(tmp_path)


def test_a_seal_reads_its_license_s_name_where_it_names_no_shorter_rim(
    declared: Licensing
):
    """
    Asserts that a seal's foot reads its license's name beside its version
    where it declares no shorter rim, and its rim alone where it does.
    """
    seal = declared.sources["aviso2024"].seal
    assert seal is not None
    assert [
        seal.under,
        seal.model_copy(update={"rim": None, "version": None}).under
    ] == [
        "AVISO 1.0", "AVISO License"
    ]


@mark.parametrize(
    ("source", "expected"),
    [
        param(
            "usgs1994",
            [
                "USGS makes them.", "The citation.",
                "Credit: USGS.",
                "The terms at <https://example.org/usgs> read, in part:",
                "> Public domain."
            ],
            id = "quoted"
        ),
        param(
            "aviso2024",
            [
                "AVISO makes them.", "The citation.",
                "Credit: AVISO.", "The terms are at <https://example.org/aviso>."
            ],
            id = "address-alone"
        ),
        param(
            "coops2026",
            ["Someone makes them.", "The citation."],
            id = "no-terms"
        )
    ]
)
def test_a_source_s_notice_keeps_each_paragraph_its_terms_ask(
    declared : Licensing,
    expected : list[str],
    source   : str
):
    """
    Asserts that a notice sets who produced the data and the citation, then
    the acknowledgment and the terms wherever the source holds them.
    """
    assert declared.sources[source].notice("The citation.") == expected


def test_a_source_naming_a_license_the_declaration_lacks_is_refused(tmp_path: Path):
    """
    Asserts that a source naming no entry of the declaration as its license
    fails to validate.
    """
    (tmp_path / Licensing.file).parent.mkdir(parents=True)
    (tmp_path / Licensing.file).write_text(
        TEXT.replace('name           = "AVISO"', 'license = "NOPE"\nname = "AVISO"')
    )

    with raises(ValidationError, match="aviso2024 names NOPE, which no license holds"):
        Licensing.read(tmp_path)


def test_a_source_without_a_seal_writes_no_badge(
    declared   : Licensing,
    references : Bibliography
):
    """
    Asserts that asking a source no seal is declared for to write its badge
    raises, naming the source.
    """
    with raises(ValueError, match="USGS takes no seal"):
        declared.sources["usgs1994"].sealed(
            None,
            references.datasets["usgs1994"],
            "usgs1994"
        )


@mark.parametrize(
    "key",
    [
        key
        for key, source in Licensing.shipped().sources.items()
        if source.acknowledgment
    ]
)
def test_each_source_s_acknowledgment_stands_in_the_data_page_s_credits(
    key     : str,
    shipped : Licensing
):
    """
    Asserts that the data page's credits carry the acknowledgment of each
    source whose terms ask one.
    """
    assert shipped.sources[key].acknowledgment in shipped.credits


def test_an_asset_holding_a_source_with_no_terms_is_refused(declared: Licensing):
    """
    Asserts that `refused` names a source with no terms under an asset, and
    none under an asset holding established sources alone.
    """
    assert declared.refused("site.tar") == ["Unknown"]
    assert declared.refused("a.tar") == []


@mark.parametrize("pack", [*Pack])
def test_each_tar_falls_under_a_source(pack: Pack, shipped: Licensing):
    """
    Asserts that the declaration lists a source under each tar, which
    `tidemark pack` refuses a tar for lacking.
    """
    assert shipped.holding(pack.asset)


def test_each_page_reading_the_coastline_links_the_command_making_it(
    pytestconfig : Config,
    shipped      : Licensing
):
    """
    Asserts that each page citing the coastline or naming the column
    measured from it sets the sentence linking the command making the cut.
    """
    offer = shipped.offered

    assert [
        path.name
        for path in (pytestconfig.rootpath / "docs/pages").rglob("*.md")
        if search(r"\[\^osm2026\]|`coastline_distance`", text := path.read_text())
        and offer not in text
    ] == []
    assert offer in (
        pytestconfig.rootpath / "docs/pages/reproduce/sandbox/index.md"
    ).read_text()


def test_gmrt_s_seal_links_the_grid_s_doi_while_its_entry_keeps_the_article_s(
    references : Bibliography,
    shipped    : Licensing
):
    """
    Asserts that GMRT's seal links its record to the grid's DOI beside the
    publisher DataCite records for it, while the entry its citation reads
    keeps the DOI of the article describing the grid.
    """
    entry  = references.datasets["ryan2009"]
    record = shipped.sources["ryan2009"].sealed(None, entry, "ryan2009")

    assert [record["doi"], record["link"], record["publisher"], entry.doi] == [
        "10.1594/IEDA/100001", "https://doi.org/10.1594/IEDA/100001",
        "Integrated Earth Data Applications (IEDA)", "10.1029/2008GC002332"
    ]


def test_the_attribution_names_each_license_above_the_sources_by_what_each_provides(
    declared: Licensing
):
    """
    Asserts that the README's region names each license, linking the one
    with an address, above one line for what the project reads, in the order
    the declaration first lists it, linking each source with terms.
    """
    assert declared.attribution.splitlines() == [
        "The licenses are MIT and [BY](https://example.org/by).", "",
        "- Water levels come from [USGS](https://example.org/usgs) and Unknown.",
        "- Heights come from [AVISO](https://example.org/aviso)."
    ]


def test_the_catalog_tar_falls_under_each_service_whose_answers_it_holds(
    shipped: Licensing
):
    """
    Asserts that the catalog's tar names the ERDDAP, the USGS, and each NOAA
    service it holds answers from.
    """
    assert sorted(shipped.holding(Pack.CATALOG.asset)) == [
        "coops2026", "gmri2026", "ngs2026", "noaa2026", "usgs1994"
    ]


def test_the_credited_document_lists_each_kind_and_each_source_by_its_key(
    declared   : Licensing,
    references : Bibliography
):
    """
    Asserts that the Credits widget's document lists each kind in its order
    above each source in the order of its key, under its kind, by its short
    name and the year its entry gives, beside the citation that entry writes
    and the source's acknowledgment and producer.
    """
    credited = declared.credited(references)
    entry    = references.datasets["aviso2024"]

    assert credited["kinds"] == [
        "Gauges", "Satellites", "Datums", "Survey Marks", "Coastlines", "Seafloor"
    ]
    assert credited["seals"] == [
        {
            "changed"   : "AVISO.",
            "creators"  : "AVISO/DUACS",
            "doi"       : entry.doi,
            "key"       : "aviso2024",
            "license"   : "AVISO License",
            "link"      : f"https://doi.org/{entry.doi}",
            "over"      : entry.authors,
            "publisher" : entry.publisher,
            "short"     : "AVISO",
            "term"      : "§3.1 Attribution",
            "terms"     : "https://example.org/aviso",
            "title"     : entry.title,
            "under"     : "AVISO 1.0",
            "version"   : "1.0",
            "year"      : entry.year
        }
    ]
    assert credited["sources"] == [
        {
            "acknowledgment" : acknowledgment,
            "citation"       : references.entries[key].reference,
            "key"            : key,
            "kind"           : kind,
            "producer"       : producer,
            "short"          : short,
            "year"           : references.entries[key].year
        }
        for key, kind, short, acknowledgment, producer in [
            ("coops2026", "Gauges", "Unknown", None, "Someone makes them."),
            (
                "usgs1994", "Gauges", "USGS", "Credit: USGS.", "USGS makes them."
            )
        ]
    ]


def test_the_credits_set_every_source_s_notice_in_the_order_of_its_key(
    declared: Licensing
):
    """
    Asserts that `credits` writes one item for each source, in the order of
    its key, naming it beside the marker citing it above who produced the
    data, the acknowledgment where it has one, and the terms' address beside
    each passage quoted where it has them.
    """
    assert declared.credits.splitlines() == [
        "- **AVISO**[^aviso2024]. AVISO makes them. *Credit: AVISO.* The terms are at "
        "<https://example.org/aviso>.",
        "- **Unknown**[^coops2026]. Someone makes them.",
        "- **USGS**[^usgs1994]. USGS makes them. *Credit: USGS.* The terms at "
        '<https://example.org/usgs> read, in part, *"Public domain."*'
    ]


def test_the_expression_names_each_license_covering_a_shipped_file(declared: Licensing):
    """
    Asserts that the wheel's expression and license texts follow the files
    it ships, in the declaration's order, leaving out a license covering
    none.
    """
    assert declared.expression(["src/a.py"]) == "MIT"
    assert declared.expression(["data/a.svg", "src/a.py"]) == "MIT AND BY"
    assert declared.texts(["src/a.py"]) == ["LICENSE.md"]
    assert declared.code == "MIT"


def test_the_level_3_tar_carries_each_modification_beside_the_coastline_s_license(
    references : Bibliography,
    shipped    : Licensing,
    subtests   : Subtests
):
    """
    Asserts that the Level 3 tar falls under the AVISO License and the Open
    Database License, and that the data page's credits and the release's
    notice state the modifications beside the share-alike terms over
    `coastline_distance`.
    """
    asset = Pack.SWOT_L3_UNSMOOTHED.asset

    assert [*shipped.holding(asset)] == ["aviso2024", "osm2026"]
    assert shipped.licenses["ODbL-1.0"].carries(asset)

    for kind, written in {
        "credits" : shipped.credits,
        "notice"  : shipped.notice(references, {})
    }.items():
        with subtests.test(kind):
            assert shipped.sources["aviso2024"].modified in written
            assert "Open Database License" in written
            assert "under the same license" in written


@mark.parametrize("name", AvisoSubset.added)
def test_the_credits_and_the_notice_name_each_variable_a_pack_adds(
    name       : str,
    references : Bibliography,
    shipped    : Licensing
):
    """
    Asserts that the data page's credits and the release's notice each name
    the variable `name` that a pack adds to the Level 3 tar.
    """
    assert [
        f"`{name}`" in written for written in (
            shipped.credits,
            shipped.notice(references, {})
        )
    ] == [True, True]


def test_the_opening_line_of_each_text_is_read_in_sorted_order(tmp_path: Path):
    """
    Asserts that `opening` reads the first line of each file a text pattern
    matches, in sorted order.
    """
    for name, line in (("b", "Copyright B"), ("a", "Copyright A")):
        (tmp_path / name).mkdir()
        (tmp_path / name / "OFL.txt").write_text(f"{line}\nBody\n")

    fonts = License(
        asks           = "",
        name           = "OFL",
        redistribution = "",
        scope          = "",
        text           = ("*/OFL.txt",)
    )

    assert fonts.opening(tmp_path) == ["Copyright A", "Copyright B"]


def test_the_release_notice_closes_on_how_each_tar_was_cut_under_its_name(
    references : Bibliography,
    shipped    : Licensing
):
    """
    Asserts that the notice closes on a section for each tar it is given, in
    the order of the tars' names, its heading the tar's name above how the
    fetch cut the files the tar holds.
    """
    notice = shipped.notice(
        references,
        {Pack.COAST.asset: "Cut to Maine.", Pack.COOPS.asset: "One month a file."}
    )

    assert notice.endswith(
        f"## {Pack.COAST.asset}\n\nCut to Maine.\n\n"
        f"## {Pack.COOPS.asset}\n\nOne month a file.\n"
    )


def test_the_release_notice_holds_every_established_source_and_every_license(
    references : Bibliography,
    shipped    : Licensing,
    subtests   : Subtests
):
    """
    Asserts that the notice holds a section for each source whose terms
    are established and each license, each font family's and each bundled
    package's copyright lines, and one copy of the font license's body.
    """
    notice      = shipped.notice(references, {})
    established = [each for each in shipped.sources.values() if each.established]

    assert notice.count("PREAMBLE") == 1

    for held in [
        *(f"## {source.name}\n" for source in established),
        *(f"## {each.name}\n" for each in shipped.licenses.values()),
        *(family.copyright for family in shipped.licenses["OFL-1.1"].families),
        *(line for lines in shipped.packaged.values() for line in lines[1:])
    ]:
        with subtests.test(held=held):
            assert held in notice

    assert "`katex`: Copyright (c) 2013-2020 Khan Academy" in notice
    assert "with Reserved Font Names KaTeX_AMS" in notice
    assert "`culori`: Copyright (c) 2021 Björn Ottosson" in notice
    assert "`vitepress`: Copyright (c) 2026 Lucide Icons and Contributors" in notice
    assert "`vitepress`: Copyright (c) 2013-present Cole Bemis" in notice


def test_the_shipped_seals_are_the_sources_whose_licenses_require_their_credit(
    shipped: Licensing
):
    """
    Asserts that the shipped declaration seals AVISO's product, the
    OpenStreetMap coastline, GMRT, and Statistics Canada's boundary file, in
    the order of their keys.
    """
    assert shipped.seals == ["aviso2024", "osm2026", "ryan2009", "statcan2021"]


@mark.parametrize(
    "asset",
    [*(pack.asset for pack in Pack), Release.notice, Release.site]
)
def test_the_shipped_declaration_refuses_no_release_asset(
    asset   : str,
    shipped : Licensing
):
    """
    Asserts that every asset a release lists falls under an entry and holds
    no source whose terms are not established, so neither `tidemark pack`
    nor `gha:attach` stops on it.
    """
    assert shipped.lacking(assets=[asset], files=[]) == []
    assert shipped.refused(asset) == []


def test_the_site_s_credits_file_sets_its_licenses_and_no_source(
    declared   : Licensing,
    references : Bibliography
):
    """
    Asserts that the file below the sentence pointing to the sources holds a
    section for each license the asset falls under, and none for a source.
    """
    assert findall(
        r"^#+ .*$|^Each.*$",
        declared.pointed("a.tar", references, "Each source stands elsewhere."),
        flags = M
    ) == ["# Credits for the Site", "Each source stands elsewhere.", "## Attribution"]
