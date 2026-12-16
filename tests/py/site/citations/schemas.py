"""
Pins `Study`, `Dataset`, `Bibliography`, and `Resolved`, covering
the footnote definition each form of entry takes, the entries
`Bibliography.read` refuses, the keys `unknown` names as holding no entry,
the fields `drift` reads differently from the DOI resolver's, and the record
`shelved` reads again for a file a case rewrites and copies for each case.
"""

from bibtexparser       import parse_file
from bibtexparser.model import Entry
from os                 import utime
from pathlib            import Path
from pydantic           import ValidationError
from pytest             import MonkeyPatch, mark, param, raises
from requests           import HTTPError

from tidemark.site.citations.schemas import Bibliography, Cited, Dataset, Resolved


def bibliography(text: str, tmp_path: Path) -> Bibliography:
    """
    Reads `text` as the whole of a BibTeX file with `Bibliography.read`, the
    same call the render task and `tidemark cite` both use.
    """
    path = tmp_path / "references.bib"
    path.write_text(text, encoding="utf-8")
    return Bibliography.read(path)


def dataset(**fields: str) -> str:
    """
    Writes one data product under the key `noaa2024`, produced by one
    organization and read at an address, each field of which `fields` can
    replace, add to, or, given as an empty string, leave out.
    """
    held = {
        "author"    : "{NOAA CO-OPS}",
        "shorthand" : "NOAA CO-OPS",
        "title"     : "Water Levels",
        "url"       : "https://example.org/api",
        "year"      : "2026"
    } | fields
    lines = "".join(
        f"    {name} = {{{value}}},\n" for name, value in held.items() if value
    )
    return f"@dataset{{noaa2024,\n{lines}}}\n"


@mark.parametrize(
    ("author", "fields", "cited"),
    [
        (
            "Smith, Anna",
            {},
            '[^smith2024]: Smith 2024. "Tides Along a Coast." *Ocean Science* 4: 1–9. '
            "<https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna and Jones, Ben",
            {"number": "3--4"},
            '[^smith2024]: Smith & Jones 2024. "Tides Along a Coast." *Ocean Science* '
            "4(3–4): 1–9. <https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna and Jones, Ben and Brown, Cy",
            {"number": "2", "pages": "e2024EA000001"},
            '[^smith2024]: Smith et al. 2024. "Tides Along a Coast." *Ocean Science* '
            "4(2): e2024EA000001. <https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"title": "Can a Satellite Level a Gauge?"},
            '[^smith2024]: Smith 2024. "Can a Satellite Level a Gauge?" '
            "*Ocean Science* 4: 1–9. <https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"title": "A Gauge Leveled From Orbit!"},
            '[^smith2024]: Smith 2024. "A Gauge Leveled From Orbit!" *Ocean Science* '
            "4: 1–9. <https://doi.org/10.1000/example>"
        ),
        (
            "van der Berg, Anna and Jones, Ben",
            {},
            '[^smith2024]: van der Berg & Jones 2024. "Tides Along a Coast." '
            "*Ocean Science* 4: 1–9. <https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"title": "Leveling {SWOT} Heights \\& Tides"},
            '[^smith2024]: Smith 2024. "Leveling SWOT Heights & Tides." '
            "*Ocean Science* 4: 1–9. <https://doi.org/10.1000/example>"
        ),
        (
            "G{\\'o}mez-Enri, Jes{\\'u}s and Jones, Ann and Lee, Bo",
            {},
            '[^smith2024]: Gómez-Enri et al. 2024. "Tides Along a Coast." '
            "*Ocean Science* 4: 1–9. <https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"pages": ""},
            '[^smith2024]: Smith 2024. "Tides Along a Coast." *Ocean Science* 4. '
            "<https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"pages": "", "volume": ""},
            '[^smith2024]: Smith 2024. "Tides Along a Coast." *Ocean Science*. '
            "<https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"volume": ""},
            '[^smith2024]: Smith 2024. "Tides Along a Coast." *Ocean Science* 1–9. '
            "<https://doi.org/10.1000/example>"
        ),
        (
            "Smith, Anna",
            {"journal": "", "pages": "", "volume": ""},
            '[^smith2024]: Smith 2024. "Tides Along a Coast." '
            "<https://doi.org/10.1000/example>"
        )
    ],
    ids = [
        "one-author-no-issue", "two-authors-issue-range",
        "three-authors-article-number", "question-mark",
        "exclamation-mark", "surname-particle",
        "braced-and-escaped-title", "latex-accented-surname",
        "no-pages", "no-volume",
        "pages-without-volume", "no-journal"
    ]
)
def test_each_form_of_entry_takes_the_definition_citing_a_study_sets_out(
    author   : str,
    cited    : str,
    fields   : dict[str, str],
    tmp_path : Path
):
    """
    Asserts the footnote definition each form of entry takes:

    - One surname for one author, two joined by `&`, and the first surname
      followed by `et al.` for three or more, keeping a particle such as
      `van der` in place
    - The title closed on a period unless it ends on a question mark or an
      exclamation mark
    - The journal, the volume, the issue, and the pages or the article
      number, each left out where the entry has none
    - Each range of pages or of issues written with an en dash
    - A title's braced capitals and escaped characters printed as plain text
    """
    studied = bibliography(entry(author, **fields), tmp_path)

    assert studied.studies["smith2024"].definition == cited


def entry(author: str, **fields: str) -> str:
    """
    Writes one article under the key `smith2024`, holding `author` and the
    fields every citation reads, each of which `fields` can replace, add to,
    or, given as an empty string, leave out.
    """
    held = {
        "author"  : author,
        "doi"     : "10.1000/example",
        "journal" : "Ocean Science",
        "pages"   : "1--9",
        "title"   : "Tides Along a Coast",
        "volume"  : "4",
        "year"    : "2024"
    } | fields
    lines = "".join(
        f"    {name} = {{{value}}},\n" for name, value in held.items() if value
    )
    return f"@article{{smith2024,\n{lines}}}\n"


def test_a_data_product_is_cited_beside_the_studies_but_never_listed(tmp_path: Path):
    """
    Asserts that `cite` and `unknown` read a data product beside the
    studies, whereas `listed`, which the site's list of studies reads,
    leaves it out.
    """
    read = bibliography(entry("Smith, Anna") + dataset(), tmp_path)

    assert (
        read.cite("noaa2024", "smith2024").split("\n\n"),
        read.unknown("noaa2024", "smith2024"),
        [study["key"] for study in read.listed]
    ) == (
        [read.datasets["noaa2024"].definition, read.studies["smith2024"].definition],
        [],
        ["smith2024"]
    )


@mark.parametrize(
    "text",
    [
        entry("Smith, Anna").replace("smith2024", "Smith2024"),
        entry("Smith, Anna").replace("smith2024", "smith24"),
        entry("Smith, Anna").replace("    author = {Smith, Anna},\n", "")
    ],
    ids = ["capitalized-key", "two-digit-year", "no-author"]
)
def test_an_entry_out_of_the_form_a_citation_reads_is_refused(
    text     : str,
    tmp_path : Path
):
    """
    Asserts that reading an entry raises a `ValidationError` where its
    key is not in the `<surname><year>` form or where it lacks a field the
    definition reads.
    """
    with raises(ValidationError):
        bibliography(text, tmp_path)


def test_a_second_entry_under_one_key_is_refused_at_its_line(tmp_path: Path):
    """
    Asserts that a file holding two entries under one key raises naming the
    line the second one opens on, where bibtexparser would otherwise set it
    aside and keep the first.
    """
    first = entry("Smith, Anna")

    with raises(ValueError, match=r"line 11 of .*references\.bib holds a block"):
        bibliography(f"{first}\n{first}", tmp_path)


def test_a_study_with_no_journal_or_volume_reads_alike_a_resolver_with_none(
    tmp_path: Path
):
    """
    Asserts that a study whose entry holds no journal or volume reports no
    drift against a resolver answer that holds neither.
    """
    read = bibliography(
        text = entry(
            author  = "Smith, Anna",
            journal = "",
            pages   = "",
            volume  = ""
        ),
        tmp_path = tmp_path
    )
    resolved = Resolved.model_validate(
        {
            "title"  : "Tides Along a Coast",
            "author" : [{"family": "Smith"}],
            "issued" : {"date-parts": [[2024]]}
        }
    )

    assert read.studies["smith2024"].drift(resolved) == []


@mark.parametrize(
    "product",
    [
        param(one, id=one.key)
        for one in parse_file(Bibliography.file).entries
        if one.entry_type == "dataset"
    ]
)
def test_every_data_product_says_what_the_project_reads_from_it(product: Entry):
    """
    Asserts that every data product's entry in `references.bib` carries
    an `annote`, which no record reads, since the site's citation leaves
    it out.
    """
    assert product.get("annote")


@mark.parametrize(
    "product",
    [param(one, id=key) for key, one in Bibliography.shipped().datasets.items()]
)
def test_every_data_product_the_site_cites_names_a_shorthand_and_a_link(
    product: Dataset
):
    """
    Asserts that every data product `references.bib` holds names the short
    name a caption shows and carries a DOI or an address.
    """
    assert product.shorthand and (product.doi or product.url)


def test_an_entry_of_a_type_the_file_reads_no_form_for_is_refused(tmp_path: Path):
    """
    Asserts that an entry typed other than as a study or a data product
    raises naming the line it opens on, rather than being passed over.
    """
    with raises(ValueError, match=r"line 1 of .*holds an @misc entry"):
        bibliography(dataset().replace("@dataset", "@misc"), tmp_path)


def test_every_entry_the_bibliography_holds_reads_under_its_key(
    references: Bibliography
):
    """
    Asserts that each entry `references.bib` holds reads under its own key
    as a study or a data product, so no entry the pages cite is left out.
    """
    keys = [
        line.partition("{")[2].rstrip(",")
        for line in (
            Bibliography.file
            .read_text(encoding="utf-8")
            .splitlines()
        )
        if line.startswith("@")
    ]

    assert sorted(references.entries) == keys


@mark.parametrize(
    ("fields", "cited"),
    [
        param(
            {},
            '[^noaa2024]: NOAA CO-OPS 2026. "Water Levels." <https://example.org/api>.',
            id = "address"
        ),
        param(
            {
                "doi"       : "10.1000/levels",
                "publisher" : "NOAA",
                "url"       : "",
                "version"   : "3"
            },
            '[^noaa2024]: NOAA CO-OPS 2026. "Water Levels." Version 3. *NOAA*. '
            "<https://doi.org/10.1000/levels>.",
            id = "doi-version-publisher"
        ),
        param(
            {"author": "{U.S. Census Bureau} and {Brown University}"},
            '[^noaa2024]: U.S. Census Bureau & Brown University 2026. "Water Levels." '
            "<https://example.org/api>.",
            id = "two-producers-written-whole"
        )
    ]
)
def test_each_form_of_data_product_takes_the_definition_citing_a_study_sets_out(
    cited    : str,
    fields   : dict[str, str],
    tmp_path : Path
):
    """
    Asserts the footnote definition each form of data product's entry takes:

    - Each producer written whole, as an organization is, joined by `&`
    - The version and the publisher only where the entry holds them
    - The DOI, or else the address, closing the definition, which leaves
      out the acknowledgment the publisher's terms ask for
    """
    read = bibliography(dataset(**fields), tmp_path)

    assert (read.datasets["noaa2024"].definition, read.studies) == (cited, {})


@mark.parametrize(
    ("keys", "marked"),
    [
        param(("a",), "[^a]", id="one"),
        param(("gmri2026", "usgs1994"), "[^gmri2026][^usgs1994]", id="a-run"),
        param((), "", id="none")
    ]
)
def test_the_markers_citing_entries_run_one_straight_after_another(
    keys   : tuple[str, ...],
    marked : str
):
    """
    Asserts that `marked` writes the marker citing each key in the order
    given, with nothing between them, as a run of citations reads.
    """
    assert Cited.marked(keys) == marked


@mark.parametrize(
    "fields",
    [
        param({"url": ""}, id="neither-doi-nor-address"),
        param({"shorthand": ""}, id="no-shorthand")
    ]
)
def test_a_data_product_missing_its_link_or_its_shorthand_is_refused(
    fields   : dict[str, str],
    tmp_path : Path
):
    """
    Asserts that a data product holding neither a DOI nor an address, or
    naming no short name for a caption, is refused.
    """
    with raises(ValidationError):
        bibliography(dataset(**fields), tmp_path)


def test_the_check_resolves_each_entry_carrying_a_doi_or_those_named(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `drift` resolves every entry carrying a DOI, passing over
    an entry read at an address, or only the entries `keys` names, through
    `track`, and that a DOI the resolver refuses is reported in place of
    its fields.
    """
    resolved: list[str] = []

    def fetched(cls: type[Resolved], path: str) -> Resolved:
        resolved.append(path)
        if path == "10.1000/gone":
            raise HTTPError("404 Client Error: Not Found for url: https://doi.org/x")
        return Resolved.model_validate(
            {
                "container-title" : "Ocean Science",
                "title"           : "Tides Along a Coast",
                "volume"          : "4",
                "author"          : [{"family": "Smith"}],
                "issued"          : {"date-parts": [[2024]]}
            }
        )

    monkeypatch.setattr(Resolved, "fetched", classmethod(fetched))
    read = bibliography(
        text = entry("Smith, Anna")
        + entry("Smith, Anna", doi="10.1000/gone").replace("smith2024", "smith2024b")
        + dataset(),
        tmp_path = tmp_path
    )
    tracked: list[list[str]] = []

    def track(entries: list[Cited]) -> list[Cited]:
        tracked.append([one.key for one in entries])
        return entries

    assert (read.drift(track=track), sorted(resolved), tracked) == (
        [
            "smith2024b carries the DOI 10.1000/gone, which 404 Client Error: Not "
            "Found for url: https://doi.org/x"
        ],
        ["10.1000/example", "10.1000/gone"],
        [["smith2024", "smith2024b"]]
    )
    assert read.drift("smith2024") == []


@mark.parametrize("key", ["lichtman2025", "statcan2021"])
def test_each_definition_citing_a_study_shows_is_the_one_its_entry_takes(
    key        : str,
    references : Bibliography
):
    """
    Asserts that each worked example in `.github/CONTRIBUTING.md` → Citing
    a Study, a study's and a data product's, is exactly the definition its
    entry takes, so the section stays the one statement of each form and the
    code writes what it shows.
    """
    shown = Path(".github/CONTRIBUTING.md").read_text(encoding="utf-8")

    assert f"\n{references.entries[key].definition}\n" in shown


def test_the_listed_studies_name_each_one_as_its_citation_does(tmp_path: Path):
    """
    Asserts that `listed` sets out each study in the order of its key,
    naming its authors the way its citation does, beside its year, title,
    and journal.
    """
    studied = bibliography(
        text = entry("Smith, Anna and Jones, Ben and Brown, Cy").replace(
            "smith2024",
            "zhu2025"
        )
        + entry("Smith, Anna"),
        tmp_path = tmp_path
    )

    assert studied.listed == [
        {
            "authors" : "Smith",
            "journal" : "Ocean Science",
            "key"     : "smith2024",
            "title"   : "Tides Along a Coast",
            "year"    : "2024"
        },
        {
            "authors" : "Smith et al.",
            "journal" : "Ocean Science",
            "key"     : "zhu2025",
            "title"   : "Tides Along a Coast",
            "year"    : "2024"
        }
    ]


def test_the_resolver_is_asked_for_csl_json():
    """
    Asserts that each request to the DOI resolver goes through a session
    asking for CSL-JSON, the one format every registration agency behind
    `doi.org` answers in alike.
    """
    assert Resolved.opened(0).headers["Accept"] == (
        "application/vnd.citationstyles.csl+json"
    )


@mark.parametrize(
    ("name", "covered"),
    [
        param("NOAA CO-OPS", True, id="producer"),
        param("CO-OPS", True, id="shorthand"),
        param("NOAA", False, id="neither")
    ]
)
def test_a_data_product_covers_its_producers_and_its_shorthand(
    covered  : bool,
    name     : str,
    tmp_path : Path
):
    """
    Asserts that an operator is covered where a data product names it among
    its producers or as its short name, and by nothing else.
    """
    assert bibliography(dataset(shorthand="CO-OPS"), tmp_path).covers(name) is covered


@mark.parametrize(
    ("csl", "drift"),
    [
        param(
            {
                "container-title" : "OCEAN SCIENCE",
                "title"           : "Tides along a coast",
                "volume"          : 4,
                "author"          : [{"family": "Gomez-Enri"}, {"family": "Jones"}],
                "issued"          : {"date-parts": [[2024, 5]]}
            },
            [],
            id = "case-accents-and-numbers-read-alike"
        ),
        param(
            {
                "container-title" : "Ocean Letters",
                "issue"           : "2",
                "title"           : "Tides Along <i>a</i> Coast",
                "volume"          : "5",
                "author"          : [{"family": "Gómez-Enri"}],
                "issued"          : {"date-parts": [[2025]]}
            },
            [
                "smith2024 carries journal as 'Ocean Science' where doi.org reads "
                "'Ocean Letters'",
                "smith2024 carries year as '2024' where doi.org reads '2025'",
                "smith2024 carries volume as '4' where doi.org reads '5'",
                "smith2024 carries number as None where doi.org reads '2'",
                "smith2024 carries author count as 2 where doi.org reads 1"
            ],
            id = "journal-year-volume-issue-and-count-reported"
        )
    ]
)
def test_a_study_is_held_to_its_resolver_field_by_field(
    csl      : dict[str, object],
    drift    : list[str],
    tmp_path : Path
):
    """
    Asserts that a study reads alike the citation its resolver answers
    wherever the two differ only in case, accents, markup, or a number
    written as a number, and that every other difference is reported a line
    apiece, leaving out the pages.
    """
    read = bibliography(
        text     = entry("G{\\'o}mez-Enri, Jes{\\'u}s and Jones, Ann", pages="99"),
        tmp_path = tmp_path
    )

    assert read.studies["smith2024"].drift(Resolved.model_validate(csl)) == drift


def test_unknown_names_each_key_no_entry_holds_in_order(tmp_path: Path):
    """
    Asserts that `unknown` names each missing key in the order given and
    leaves out a key the file holds.
    """
    studied = bibliography(entry("Smith, Anna"), tmp_path)

    assert studied.unknown("zhu2099", "smith2024", "abe2001") == ["zhu2099", "abe2001"]
    assert studied.unknown("smith2024") == []


@mark.parametrize(
    ("csl", "drift"),
    [
        param(
            {
                "publisher" : "NOAA",
                "title"     : "Water levels",
                "version"   : "3",
                "author"    : [{"literal": "NOAA CO-OPS"}],
                "issued"    : {"date-parts": [[2026]]}
            },
            [],
            id = "matching"
        ),
        param(
            {
                "title"   : "Water Levels",
                "version" : "4",
                "author"  : [{"literal": "CO-OPS"}],
                "issued"  : {"date-parts": [[2026]]}
            },
            [
                "noaa2024 carries producers as ['NOAA CO-OPS'] where doi.org reads "
                "['CO-OPS']",
                "noaa2024 carries version as '3' where doi.org reads '4'"
            ],
            id = "producer-and-version-reported"
        ),
        param(
            {
                "publisher" : "CNES",
                "title"     : "Water Heights",
                "version"   : "3",
                "author"    : [{"literal": "NOAA CO-OPS"}],
                "issued"    : {"date-parts": [[2025]]}
            },
            [
                "noaa2024 carries title as 'Water Levels' where doi.org reads 'Water "
                "Heights'",
                "noaa2024 carries year as '2026' where doi.org reads '2025'",
                "noaa2024 carries publisher as 'NOAA' where doi.org reads 'CNES'"
            ],
            id = "title-year-and-publisher-reported"
        )
    ]
)
def test_a_data_product_is_held_to_its_resolver_field_by_field(
    csl      : dict[str, object],
    drift    : list[str],
    tmp_path : Path
):
    """
    Asserts that a data product is compared on its title, its year, and
    its producers, and on its version and its publisher wherever both sides
    hold one.
    """
    read = bibliography(
        text = dataset(
            doi       = "10.1000/levels",
            publisher = "NOAA",
            url       = "",
            version   = "3"
        ),
        tmp_path = tmp_path
    )

    assert read.datasets["noaa2024"].drift(Resolved.model_validate(csl)) == drift


@mark.parametrize(
    ("value", "reduced"),
    [
        param("Sea‐Level, Non‑Tidal, 1‒2", "sea-level, non-tidal, 1-2", id="hyphens"),
        param("1990–2020 — Maine", "1990-2020 - maine", id="en-and-em-dash"),
        param("‘Tides’ at the Gauge’s", "'tides' at the gauge's", id="single-quotes"),
        param("“Water” Levels", '"water" levels', id="double-quotes")
    ]
)
def test_a_dash_or_a_quotation_mark_reads_as_its_plain_form(reduced: str, value: str):
    """
    Asserts that `plain` reads every dash as a hyphen and every curly
    quotation mark as a straight one, so a title an agency sets with a
    typographic dash or quotation mark reads alike the entry's.
    """
    assert Cited.plain(value) == reduced


@mark.usefixtures("shelved")
def test_a_file_rewritten_to_its_old_size_and_time_reads_afresh_through_shelved(
    tmp_path: Path
):
    """
    Asserts that `shelved` reads a file again once its bytes change, even
    where the rewrite keeps the size and the modification time the first
    read saw, as a copy keeping metadata or a coarse clock leaves them.
    """
    bibliography(dataset(), tmp_path)
    path = tmp_path / "references.bib"
    held = path.stat()
    path.write_text(dataset(year="2025"), encoding="utf-8")
    utime(path, ns=(held.st_atime_ns, held.st_mtime_ns))

    assert Bibliography.read(path).datasets["noaa2024"].year == "2025"


@mark.usefixtures("shelved")
def test_each_read_through_shelved_returns_a_record_of_its_own(tmp_path: Path):
    """
    Asserts that `shelved` returns an equal but distinct record on each read
    of an unchanged file, so no case changes the record another reads.
    """
    first, second = bibliography(dataset(), tmp_path), bibliography(dataset(), tmp_path)

    assert first == second
    assert first is not second
    assert first.datasets["noaa2024"].names is not second.datasets["noaa2024"].names
