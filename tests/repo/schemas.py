"""
Pins the annotation a `Finding` writes, which the runner reads to place the
finding on the file and the line it names, the message a `Parity` reports
where its two sides differ, the label names the `Registry` declares and
admits, and what each `Author` the citation names links to.
"""

from pathlib      import Path
from pydantic     import ValidationError
from pytest       import mark, param, raises
from urllib.parse import urlsplit

from tidemark.repo.schemas import Author, Citation, Finding, Parity, Registry

# One case for each author `CITATION.cff` names, read as the suite collects its tests
AUTHORS = [param(author, id=author.login) for author in Citation.read().authors]


@mark.parametrize(
    "finding, annotation",
    [
        param(
            Finding(file=Path("a.yml"), line=3, message="broken"),
            "::error file=a.yml,line=3::broken",
            id = "a-file-and-a-line"
        ),
        param(
            Finding(file=Path("a.yml"), message="broken"),
            "::error file=a.yml::broken",
            id = "a-file-alone"
        ),
        param(Finding(message="broken"), "::error::broken", id="no-file-or-line"),
        param(
            Finding(level="warning", message="passed on"),
            "::warning::passed on",
            id = "a-warning"
        )
    ]
)
def test_a_finding_writes_the_annotation_the_runner_places(
    annotation : str,
    finding    : Finding
):
    """
    Asserts the annotation names the level, then the file and the line where
    the finding has them, then the message.
    """
    assert finding.annotation == annotation


def test_a_pair_that_differs_names_its_label_and_both_values():
    """
    Asserts that a pair whose two sides differ reports its label beside both
    values, so the audit names the files a reader has to reconcile.
    """
    pair = Parity(
        label   = "CITATION.cff license ↔ pyproject.toml license, its first term",
        left    = "MIT",
        right   = "Apache-2.0",
        subject = "license"
    )

    assert [finding.message for finding in pair.findings] == [
        "parity mismatch in CITATION.cff license ↔ pyproject.toml license, its "
        "first term: 'MIT' vs 'Apache-2.0'"
    ]


def test_the_registry_admits_a_label_it_declares_and_refuses_another():
    """
    Pins that a label the registry names passes through as written, read the
    way `gh` names it, and that one it does not name raises.
    """
    assert Registry.admits("⛵ tooling") == "⛵ tooling"

    with raises(ValueError, match="labels.toml"):
        Registry.admits("⛵ tools")


def test_the_registry_names_every_label_it_declares():
    """
    Pins that the names read from `.github/labels.toml` are the names each
    row carries.
    """
    registry = Registry.read()

    assert registry.names == {label.name for label in registry.labels}


@mark.parametrize("author", AUTHORS)
def test_an_author_links_the_github_profile_of_their_login(author: Author):
    """
    Asserts each author's profile is the GitHub address of the login the
    citation keeps as their alias, the one `.github/CODEOWNERS` lists them
    by.
    """
    assert urlsplit(author.profile)[:3] == ("https", "github.com", f"/{author.login}")


@mark.parametrize("author", AUTHORS)
def test_the_citation_refuses_an_author_it_names_without_a_login(author: Author):
    """
    Asserts an author the citation names with no alias fails to read, so no
    name reaches the site without a profile to link to.
    """
    with raises(ValidationError, match="alias"):
        Author.model_validate(author.model_dump(by_alias=True, exclude={"login"}))
