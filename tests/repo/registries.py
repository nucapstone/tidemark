"""
Pins what each record the lift reads off a registry or an audit holds, with
every command it runs answered by `pytest-subprocess` and every PyPI read
answered through the `answering` fixture, covering the release a GitHub
repository names latest, the tags it carries, the versions mise lists, the
time PyPI uploaded a release, and the advisories each audit reports.
"""

from collections.abc   import Callable
from common.services   import Answered, Answering
from datetime          import UTC, datetime, timedelta
from json              import dumps
from pathlib           import Path
from pytest            import mark, param, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError

from tidemark.repo.registries import (
    Advisory, Published, Remote, Tag, Upload, Vulnerability
)

AUDIT = [
    "uv", "audit", "--locked", "--output-format",
    "json", "--preview-features", "audit-command,json-output"
]
NOW = datetime(2026, 10, 6, 12, tzinfo=UTC)


def test_the_latest_release_reads_its_version_without_the_v_its_tag_opens_on(
    fp: FakeProcess
):
    """
    Asserts that the latest release a repository publishes reads its tag and
    its publication time, and names its version without the `v`.
    """
    fp.register(
        ["gh", "api", "repos/jdx/mise/releases/latest"],
        stdout = dumps({"published_at": NOW.isoformat(), "tag_name": "v2026.10.3"})
    )

    latest = Published.latest("jdx/mise")

    assert (latest.tag, latest.version, latest.published) == (
        "v2026.10.3", "2026.10.3", NOW
    )


def test_the_package_audit_lists_each_advisory_once_whatever_ids_it_carries(
    fp: FakeProcess
):
    """
    Asserts that the audit reads an advisory once though uv lists it under
    each ID it carries, so an entry naming an ID an earlier one carries is
    left out.
    """
    fp.register(
        AUDIT,
        returncode = 1,
        stdout     = dumps(
            {
                "vulnerabilities": [
                    {
                        "aliases"      : aliases,
                        "id"           : identity,
                        "dependency"   : {"name": "pyjwt", "version": "2.14.0"},
                        "fix_versions" : ["2.15.0"]
                    }
                    for identity, aliases in (
                        ("PYSEC-1", ["CVE-1"]),
                        ("GHSA-1", ["CVE-1", "PYSEC-1"]),
                        ("GHSA-2", [])
                    )
                ]
            }
        )
    )

    assert [found.id for found in Vulnerability.audited()] == ["PYSEC-1", "GHSA-2"]


def test_the_site_audit_reads_each_advisory_under_its_package(fp: FakeProcess):
    """
    Asserts that the site's audit reads each advisory under the package it
    names, with its ID read off the end of its address.
    """
    fp.register(
        ["bun", "audit", "--json"],
        returncode = 1,
        stdout     = dumps(
            {
                "vite": [
                    {
                        "url"                 : "https://github.com/advisories/GHSA-1",
                        "vulnerable_versions" : "<8.3.3"
                    }
                ]
            }
        )
    )

    assert {
        name: [entry.id for entry in entries]
        for name, entries in Advisory.audited(Path(".")).items()
    } == {"vite": ["GHSA-1"]}


@mark.parametrize(
    "files, published",
    [
        param(
            [NOW + timedelta(minutes=2), NOW],
            NOW,
            id = "the first of several files"
        ),
        param([], None, id="no file at all")
    ]
)
def test_a_release_on_pypi_dates_from_its_first_file(
    answering : Answering,
    files     : list[datetime],
    published : datetime | None
):
    """
    Asserts that a release PyPI publishes dates from the earliest upload
    among its files, asking PyPI's JSON API for that release, and names no
    time where it holds no file.
    """
    session = answering(
        Upload,
        Answered(
            body = {
                "urls": [{"upload_time_iso_8601": time.isoformat()} for time in files]
            }
        )
    )

    assert Upload.of("cyclopts", "5.1.1").published == published
    assert session.calls[0]["url"] == "https://pypi.org/pypi/cyclopts/5.1.1/json"


def test_the_tags_join_every_page_of_the_listing(fp: FakeProcess):
    """
    Asserts that the tags of a repository join every page GitHub's listing
    returns, each naming the commit it carries.
    """
    fp.register(
        ["gh", "api", "repos/actions/checkout/tags", "--paginate", "--slurp"],
        stdout = dumps(
            [
                [{"name": "v7", "commit": {"sha": "a"}}],
                [{"name": "v6", "commit": {"sha": "b"}}]
            ]
        )
    )

    assert [(tag.name, tag.commit) for tag in Tag.listed("actions/checkout")] == [
        ("v7", "a"),
        ("v6", "b")
    ]


@mark.parametrize(
    "argv, read",
    [
        param(AUDIT, Vulnerability.audited, id="uv"),
        param(["bun", "audit", "--json"], lambda: Advisory.audited(Path(".")), id="bun")
    ]
)
def test_an_audit_that_stops_short_of_a_finding_stops_the_read(
    argv : list[str],
    fp   : FakeProcess,
    read : Callable[[], object]
):
    """
    Asserts that an audit exiting with a status other than the 1 it reports
    a finding with raises, as when its advisory database is unreachable,
    rather than reading as a lockfile with no advisory.
    """
    fp.register(argv, returncode=2)

    with raises(CalledProcessError):
        read()


def test_the_versions_mise_lists_carry_their_time_where_mise_names_one(fp: FakeProcess):
    """
    Asserts that each version `mise ls-remote` lists opening on the prefix
    carries the time it was published, or none where its backend names none.
    """
    fp.register(
        ["mise", "ls-remote", "--json", "node", "26.10"],
        stdout = dumps(
            [
                {"created_at": NOW.isoformat(), "version": "26.10.0"},
                {"version": "26.10.1"}
            ]
        )
    )

    assert [
        (remote.version, remote.created)
        for remote in Remote.listed(prefix="26.10", tool="node")
    ] == [("26.10.0", NOW), ("26.10.1", None)]


@mark.parametrize(
    "returncode, affected",
    [
        param(0, True, id="a version inside the range"),
        param(1, False, id="a version outside the range")
    ]
)
def test_an_advisory_affects_a_version_bun_reads_inside_its_range(
    affected   : bool,
    fp         : FakeProcess,
    returncode : int
):
    """
    Asserts that an advisory affects a version where `Bun.semver.satisfies`
    reads it inside the advisory's range, which the script bun evaluates
    reports through its exit status.
    """
    fp.register(
        ["bun", "-e", fp.any(max=1, min=1), "8.3.3", "<8.3.3"],
        returncode = returncode
    )

    assert Advisory(
        url                 = "https://example.test/GHSA-1",
        vulnerable_versions = "<8.3.3"
    ).affects(
        "8.3.3"
    ) is affected
