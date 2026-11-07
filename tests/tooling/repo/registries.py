"""
Pins what each record the lift reads out of a manager's or an audit's report
holds, with every command it runs answered by `pytest-subprocess` and the
lockfile `uv pip compile` writes answered through the `compiled` fixture,
covering the release a GitHub repository names latest, the tags it carries,
the versions mise lists, the time each release a lockfile pins was uploaded,
and the advisories each audit reports.
"""

from collections.abc   import Callable
from common.tasks      import Compiler
from datetime          import UTC, datetime, timedelta
from json              import dumps
from pathlib           import Path
from pytest            import mark, param, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError

from tidemark.tooling.repo.registries import (
    Advisory, Locked, Published, Pylock, Remote, Tags, Vulnerability
)

AUDIT = [
    "uv", "audit", "--locked", "--output-format",
    "json", "--preview-features", "audit-command,json-output"
]
NOW = datetime(2026, 10, 6, 12, tzinfo=UTC)


@mark.parametrize(
    "files, released",
    [
        param(
            {
                "sdist"  : {"upload-time": NOW},
                "wheels" : [{"upload-time": NOW + timedelta(minutes=2)}]
            },
            NOW,
            id = "a source archive uploaded first"
        ),
        param(
            {"wheels": [{}, {"upload-time": NOW}]},
            NOW,
            id = "a wheel naming no time beside one naming it"
        ),
        param(
            {
                "wheels": [
                    {"upload-time": NOW + timedelta(minutes=2)},
                    {"upload-time": NOW}
                ]
            },
            NOW,
            id = "the earliest of several wheels"
        ),
        param({}, None, id="no file at all")
    ]
)
def test_a_locked_release_reads_every_file_naming_an_upload_time(
    files    : dict,
    released : datetime | None
):
    """
    Asserts that a locked release dates from the earliest upload among its
    source archive and its wheels, passing over a file whose index names no
    upload time, and names no time where it holds no file.
    """
    locked = Locked.model_validate({"name": "cyclopts", "version": "5.1.1", **files})

    assert locked.released == released


def test_a_compiled_lockfile_names_each_release_under_its_package(compiled: Compiler):
    """
    Asserts that the lockfile `uv pip compile` writes reads each release it
    pins under its package's name, beside the upload time its files name.
    """
    compiled(("cyclopts", "5.1.1", NOW), flags=("--no-deps",))

    locked = Pylock.compiled(["cyclopts==5.1.1"], "--no-deps").named["cyclopts"]

    assert (locked.version, locked.released) == ("5.1.1", NOW)


def test_the_latest_release_reads_its_tag_and_its_publication_time(fp: FakeProcess):
    """
    Asserts that the latest release a repository publishes reads its tag and
    its publication time out of `gh release view`.
    """
    fp.register(
        [
            "gh", "release", "view", "--json",
            "publishedAt,tagName", "--repo", "jdx/mise-action"
        ],
        stdout = dumps({"publishedAt": NOW.isoformat(), "tagName": "v5.1.1"})
    )

    latest = Published.latest("jdx/mise-action")

    assert (latest.tag, latest.published) == ("v5.1.1", NOW)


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


def test_the_tags_name_the_commit_each_carries_and_each_commit_by_its_longest_tag(
    fp: FakeProcess
):
    """
    Asserts that the tags read the commit each one names out of `git
    ls-remote`, the commit an annotated tag names in place of the tag's
    own object, and name a commit by the longest tag carrying it, or by the
    commit itself where no tag carries it.
    """
    fp.register(
        ["git", "ls-remote", "--tags", "https://github.com/actions/checkout"],
        stdout = "a\trefs/tags/v7\nt\trefs/tags/v7.0.1\na\trefs/tags/v7.0.1^{}\n"
    )

    tags = Tags.listed("actions/checkout")

    assert (tags.commits, tags.naming("a"), tags.naming("b")) == (
        {"v7": "a", "v7.0.1": "a"},
        "v7.0.1", "b"
    )


@mark.parametrize(
    "argv, read, returncode",
    [
        param(AUDIT, Vulnerability.audited, 2, id="uv"),
        param(
            ["bun", "audit", "--json"],
            lambda: Advisory.audited(Path(".")),
            1,
            id = "bun"
        )
    ]
)
def test_an_audit_that_stops_short_of_a_finding_stops_the_read(
    argv       : list[str],
    fp         : FakeProcess,
    read       : Callable[[], object],
    returncode : int
):
    """
    Asserts that an audit that cannot reach its advisory database raises
    rather than reading as a lockfile with no advisory, whether it exits
    with a status other than the 1 it reports a finding with, as `uv audit`
    does, or exits 1 printing no report, as `bun audit` does.
    """
    fp.register(argv, returncode=returncode)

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
