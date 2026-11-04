"""
Pins the annotation a `Finding` writes, which the runner reads to place the
finding on the file and the line it names, the message a `Parity` reports
where its two sides differ, the label names the `Registry` declares and
admits, what each `Author` the citation names links to, its GitHub profile
and the LinkedIn profile it may give, the image a `Job` runs on and the runs
it starts, and the platforms a `ToolPin` covers.
"""

from pathlib      import Path
from pydantic     import ValidationError
from pytest       import mark, param, raises
from urllib.parse import urlsplit

from tidemark.repo.schemas import Author, Citation, Finding, Job, Parity, Registry, ToolPin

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
    "runs_on, image",
    [
        param("ubuntu-26.04", "ubuntu-26.04", id="alone"),
        param(
            "${{ vars.SHIPYARD == 'true' && 'shipyard' || 'ubuntu-26.04' }}",
            "ubuntu-26.04",
            id = "inside an expression"
        ),
        param(None, None, id="a reusable workflow")
    ]
)
def test_a_job_names_the_image_it_runs_on_alone_or_past_an_expressions_fallback(
    image   : str | None,
    runs_on : str | None
):
    """
    Asserts that a job's image is its `runs-on` where that names one alone,
    the image an expression falls back on past its last `||`, and nothing
    for a job calling a reusable workflow, which names no runner.
    """
    assert Job.model_validate({"runs-on": runs_on}).image == image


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
    "platforms, platform, covered",
    [
        param((), "windows-x64", True, id="every platform"),
        param(("macos/arm64",), "macos-arm64", True, id="its architecture"),
        param(("macos/arm64",), "macos-x64-baseline", False, id="another architecture"),
        param(("linux",), "linux-arm64-musl", True, id="its system"),
        param(("linux",), "macos-arm64", False, id="another system")
    ]
)
def test_a_tool_pin_covers_each_platform_its_os_names(
    covered   : bool,
    platform  : str,
    platforms : tuple[str, ...]
):
    """
    Asserts that a pin naming no `os` covers every platform the lockfile
    locks, and one naming systems, or systems beside architectures, covers
    the platforms they name alone.
    """
    assert ToolPin(os=platforms, version="1.0.0").covers(platform) is covered
