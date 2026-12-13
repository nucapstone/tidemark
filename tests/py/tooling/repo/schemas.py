"""
Pins the annotation a `Finding` writes, which the runner reads to place
the finding on the file and the line it names, the message a `Parity`
reports where its two sides differ, the label names the `Registry` admits,
what each `Author` the citation names links to, its GitHub profile and the
LinkedIn profile it may give, the runs a `Job` starts, and what a spec's
`Frontmatter` accepts and rejects.
"""

from pathlib      import Path
from pydantic     import ValidationError
from pytest       import mark, param, raises
from urllib.parse import urlsplit

from tidemark.tooling.repo.schemas import (
    Author,
    Citation,
    Finding,
    Frontmatter,
    Job,
    Parity,
    Registry
)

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


def test_a_spec_the_rules_allow_validates():
    """
    Pins a frontmatter carrying every field it may, with an issue number and
    a slug among its blockers.
    """
    fields = {
        "title"   : "A title",
        "depends" : [12, "gauge-catalog"],
        "labels"  : ["⛵ tooling"]
    }

    assert Frontmatter.model_validate(fields).depends == (12, "gauge-catalog")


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


@mark.parametrize("author", AUTHORS)
@mark.parametrize(
    "website, listed",
    [
        param(None, {}, id="no-website"),
        param(
            "https://www.linkedin.com/in/ada-lovelace/",
            {"linkedin": "https://www.linkedin.com/in/ada-lovelace/"},
            id = "a-linkedin-profile"
        )
    ]
)
def test_an_author_lists_a_linkedin_profile_only_where_they_give_one(
    author  : Author,
    website : str | None,
    listed  : dict[str, str]
):
    """
    Asserts an author is listed for the site by their given name, their
    GitHub login, and their name beside their GitHub profile, and beside the
    LinkedIn profile the citation's `website` holds only where it holds one.
    """
    given = Author.model_validate(
        author.model_dump(by_alias=True, exclude={"linkedin"})
        | ({"website": website} if website else {})
    )

    assert given.listed == {
        "given"   : author.given,
        "login"   : author.login,
        "name"    : author.name,
        "profile" : author.profile
    } | listed


@mark.parametrize("author", AUTHORS)
@mark.parametrize(
    "website",
    [
        param("https://ada.example.com/", id="another-site"),
        param("https://www.linkedin.com/company/ada/", id="a-company-page"),
        param("http://www.linkedin.com/in/ada/", id="not-https")
    ]
)
def test_the_citation_refuses_a_website_that_is_no_linkedin_profile(
    author  : Author,
    website : str
):
    """
    Asserts an author's `website` reads only as the address of a LinkedIn
    profile, the one link the site sets beside their GitHub profile.
    """
    with raises(ValidationError, match="website"):
        Author.model_validate(author.model_dump(by_alias=True) | {"website": website})


@mark.parametrize(
    "strategy, runs",
    [
        param({}, 1, id="no matrix"),
        param({"matrix": {"include": [{"name": "a"}, {"name": "b"}]}}, 2, id="two rows")
    ]
)
def test_a_job_starts_one_run_for_each_row_of_its_matrix(runs: int, strategy: dict):
    """
    Asserts that a job starts one run for each row its matrix lists, and one
    where it lists none.
    """
    assert Job.model_validate({"strategy": strategy}).runs == runs


@mark.parametrize(
    "command",
    [
        param("mise run site:axe", id="bare"),
        param("mise run site:axe -- --project dark", id="with arguments")
    ]
)
def test_a_row_names_the_task_it_runs_without_its_arguments(command: str):
    """
    Asserts that a matrix row names the task its command runs, whatever
    arguments the command passes the task.
    """
    job = Job.model_validate(
        {"strategy": {"matrix": {"include": [{"command": command}]}}}
    )
    assert job.tasks == ["site:axe"]


def test_the_registry_admits_a_label_it_declares_and_refuses_another():
    """
    Pins that a label the registry names passes through as written, read the
    way `gh` names it, and that one it does not name raises.
    """
    assert Registry.admits("⛵ tooling") == "⛵ tooling"

    with raises(ValueError, match="settings.toml"):
        Registry.admits("⛵ tools")


@mark.parametrize(
    ("fields", "location"),
    [
        param({"status": "open"}, ("status",), id="undeclared-field"),
        param({"labels": ["⛵ tools"]}, ("labels", 0), id="unregistered-label"),
        param(
            {"depends": ["gauge_catalog"]},
            ("depends", 0),
            id = "slug-with-an-underscore"
        ),
        param({"depends": ["Gauge-Catalog"]}, ("depends", 0), id="slug-with-a-capital"),
        param(
            {"depends": ["gauge-"]},
            ("depends", 0),
            id = "slug-with-a-trailing-hyphen"
        ),
        param(
            {"depends": ["gauge--catalog"]},
            ("depends", 0),
            id = "slug-with-an-empty-segment"
        ),
        param({"depends": [1.5]}, ("depends", 0), id="fractional-number"),
        param({"depends": [True]}, ("depends", 0), id="boolean"),
        param({"depends": [0]}, ("depends", 0), id="zero"),
        param({"depends": [-3]}, ("depends", 0), id="negative-number")
    ]
)
def test_a_field_the_rules_refuse_fails_at_its_location(
    fields   : dict,
    location : tuple
):
    """
    Pins the location each refused field reports, which is the line `Spec`
    names in its finding.
    """
    with raises(ValidationError) as refused:
        Frontmatter.model_validate(fields)

    assert {error["loc"][:2] for error in refused.value.errors()} == {location}
