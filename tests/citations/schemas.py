"""
Pins `Study` and `Bibliography`, covering the footnote definition each
form of entry takes, the entries `Bibliography.read` refuses, and the keys
`unknown` names as holding no entry.
"""

from pathlib  import Path
from pydantic import ValidationError
from pytest   import mark, raises

from tidemark.citations.schemas import Bibliography, Study


def bibliography(text: str, tmp_path: Path) -> Bibliography:
    """
    Reads `text` as the whole of a BibTeX file with `Bibliography.read`, the
    same call the render task and `tidemark cite` both use.
    """
    path = tmp_path / "references.bib"
    path.write_text(text, encoding="utf-8")
    return Bibliography.read(path)


def entry(author: str, **fields: str) -> str:
    """
    Writes one article under the key `smith2024`, holding `author` and the
    fields every citation reads, each of which `fields` can replace or add
    to.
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
    lines = "".join(f"    {name} = {{{value}}},\n" for name, value in held.items())
    return f"@article{{smith2024,\n{lines}}}\n"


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
        )
    ],
    ids = [
        "one-author-no-issue", "two-authors-issue-range",
        "three-authors-article-number", "question-mark",
        "exclamation-mark", "surname-particle",
        "braced-and-escaped-title", "latex-accented-surname"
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
    - The issue left out where the entry has none
    - Each range of pages or of issues written with an en dash
    - A title's braced capitals and escaped characters printed as plain text
    """
    studied = bibliography(entry(author, **fields), tmp_path)

    assert studied.studies["smith2024"].definition == cited


def test_a_second_entry_under_one_key_is_refused_at_its_line(tmp_path: Path):
    """
    Asserts that a file holding two entries under one key raises naming the
    line the second one opens on, where bibtexparser would otherwise set it
    aside and keep the first.
    """
    first = entry("Smith, Anna")

    with raises(ValueError, match=r"line 11 of .*references\.bib holds a block"):
        bibliography(f"{first}\n{first}", tmp_path)


def test_a_study_names_at_least_one_author():
    """
    Asserts that a study with no author is refused, since a citation opens
    on the first author's surname.
    """
    with raises(ValidationError):
        Study(
            doi      = "10.1000/example",
            journal  = "Ocean Science",
            key      = "smith2024",
            pages    = "1",
            surnames = [],
            title    = "Tides",
            volume   = "4",
            year     = "2024"
        )


@mark.parametrize(
    "text",
    [
        entry("Smith, Anna").replace("smith2024", "Smith2024"),
        entry("Smith, Anna").replace("smith2024", "smith24"),
        entry("Smith, Anna").replace("    volume = {4},\n", ""),
        entry("Smith, Anna").replace("    author = {Smith, Anna},\n", "")
    ],
    ids = ["capitalized-key", "two-digit-year", "no-volume", "no-author"]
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


def test_every_entry_the_bibliography_holds_reads_as_a_study(references: Bibliography):
    """
    Asserts that each entry `docs/references.bib` holds reads under its own
    key, so no entry the pages cite is left out of the studies.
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

    assert list(references.studies) == keys


def test_the_definition_citing_a_study_shows_is_the_one_its_entry_takes(
    references: Bibliography
):
    """
    Asserts that the worked example in `.github/CONTRIBUTING.md` → Citing
    a Study is exactly the definition `lichtman2025`'s entry takes, so the
    section stays the one statement of the form and the code writes what
    it shows.
    """
    shown = Path(".github/CONTRIBUTING.md").read_text(encoding="utf-8")

    assert f"\n{references.studies['lichtman2025'].definition}\n" in shown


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


def test_unknown_names_each_key_no_entry_holds_in_order(tmp_path: Path):
    """
    Asserts that `unknown` names each missing key in the order given and
    leaves out a key the file holds.
    """
    studied = bibliography(entry("Smith, Anna"), tmp_path)

    assert studied.unknown("zhu2099", "smith2024", "abe2001") == [
        "zhu2099 names no entry in docs/references.bib",
        "abe2001 names no entry in docs/references.bib"
    ]
    assert studied.unknown("smith2024") == []
