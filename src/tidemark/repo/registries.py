"""
Holds the records the `lock:lift` task reads off the registries publishing
what the repository pins and off the advisories the audits report, meaning
`Published`, the latest release a GitHub repository publishes, `Tag`, one
tag it carries, `Remote`, one version mise lists for a tool, `Upload`, one
release PyPI publishes, `Vulnerability`, one advisory `uv audit` reports,
and `Advisory`, one advisory `bun audit` reports, beside `audit`, which
reads either audit's report. The GitHub records read through `GhCall`
from `task_io`, which the editable install puts on the path, so the module
imports only inside a checkout.
"""

from collections.abc import Sequence
from datetime        import datetime
from pathlib         import Path
from pydantic        import AliasPath, BaseModel, Field
from pydantic_core   import from_json
from subprocess      import check_output, run
from task_io         import GhCall
from typing          import Any, ClassVar, Self

from tidemark.gauges.schemas import Fetched, Retrieved


class Advisory(BaseModel, extra="ignore", frozen=True):
    """
    One advisory `bun audit --json` reports against a package
    `docs/bun.lock` pins, naming the versions it affects as a range in the
    grammar npm writes ranges in.
    """

    url   : str
    range : str = Field(validation_alias="vulnerable_versions")

    @property
    def id(self) -> str:
        """
        Reads the advisory's ID off the end of its address.
        """
        return self.url.rpartition("/")[2]

    def affects(self, version: str) -> bool:
        """
        Tells whether `version` falls inside the range, as
        `Bun.semver.satisfies` reads it, which is bun's reading of npm's
        range grammar.
        """
        return run(
            [
                "bun", "-e",
                "process.exit(Bun.semver.satisfies(...process.argv.slice(-2)) ? 0 : 1)",
                version,
                self.range
            ],
            capture_output = True
        ).returncode == 0

    @classmethod
    def audited(cls, folder: Path) -> dict[str, list[Self]]:
        """
        Reads every advisory `bun audit` reports against the lockfile in
        `folder`, under the name of the package each names.
        """
        return {
            name: [cls.model_validate(entry) for entry in entries]
            for name, entries in audit(["bun", "audit", "--json"], folder).items()
        }


class Distribution(Retrieved):
    """
    One file of a release PyPI publishes, as its JSON API describes it.
    """

    uploaded: datetime = Field(validation_alias="upload_time_iso_8601")
    """
    When the file was uploaded.
    """


class Published(BaseModel, extra="ignore", frozen=True):
    """
    The latest release a GitHub repository publishes, as GitHub's endpoint
    for it describes it, which leaves out a draft and a prerelease.
    """

    published : datetime = Field(validation_alias="published_at")
    tag       : str      = Field(validation_alias="tag_name")

    @property
    def version(self) -> str:
        """
        Reads the version the tag names, without the `v` it may open on.
        """
        return self.tag.removeprefix("v")

    @classmethod
    def latest(cls, repository: str) -> Self:
        """
        Reads the latest release of `repository`, named as `owner/name`.
        """
        return cls.model_validate(
            GhCall.of("api", f"repos/{repository}/releases/latest").read()
        )


class Remote(BaseModel, extra="ignore", frozen=True):
    """
    One version of a tool as `mise ls-remote --json` lists it, beside the
    time it was published where its backend reports one.
    """

    version : str
    created : datetime | None = Field(default=None, validation_alias="created_at")

    @classmethod
    def listed(cls, prefix: str, tool: str) -> list[Self]:
        """
        Lists every version of `tool` mise reports opening on `prefix`.
        """
        return [
            cls.model_validate(entry)
            for entry in from_json(
                check_output(["mise", "ls-remote", "--json", tool, prefix], text=True)
            )
        ]


class Tag(BaseModel, extra="ignore", frozen=True):
    """
    One tag a GitHub repository carries, beside the commit it names, as
    GitHub's listing of a repository's tags describes it.
    """

    name   : str
    commit : str = Field(validation_alias=AliasPath("commit", "sha"))

    @classmethod
    def listed(cls, repository: str) -> list[Self]:
        """
        Lists every tag `repository`, named as `owner/name`, carries, across
        every page of GitHub's listing.
        """
        return GhCall.of(
            "api",
            f"repos/{repository}/tags",
            "--paginate",
            "--slurp"
        ).entries(cls.model_validate)


class Vulnerability(BaseModel, extra="ignore", frozen=True):
    """
    One advisory `uv audit` reports against a package version a lockfile
    pins, beside the other IDs it carries and the versions that fix it.
    """

    aliases : list[str]
    id      : str
    fixes   : list[str] = Field(validation_alias="fix_versions")
    package : str       = Field(validation_alias=AliasPath("dependency", "name"))
    version : str       = Field(validation_alias=AliasPath("dependency", "version"))

    @property
    def named(self) -> set[str]:
        """
        Gathers every ID the advisory carries, its own beside its aliases.
        """
        return {self.id, *self.aliases}

    @classmethod
    def audited(cls, *scope: str) -> list[Self]:
        """
        Reads every advisory `uv audit` reports against the lockfile `scope`
        points it at, where the audit lists one advisory under each ID it
        carries, so an entry whose ID or alias an earlier one already names
        is left out.
        """
        seen     = set()
        distinct = []
        for entry in audit(
            argv = [
                "uv", "audit", "--locked", "--output-format",
                "json", "--preview-features", "audit-command,json-output",
                *scope
            ]
        )["vulnerabilities"]:
            vulnerability = cls.model_validate(entry)
            if seen.isdisjoint(vulnerability.named):
                distinct.append(vulnerability)
            seen |= vulnerability.named

        return distinct


class Upload(Fetched):
    """
    One release of a package PyPI publishes, as its JSON API describes the
    files the release holds.
    """

    service: ClassVar[str] = "https://pypi.org/pypi/"

    urls: list[Distribution]
    """
    Every file the release holds, its wheels and its source archive alike.
    """

    @property
    def published(self) -> datetime | None:
        """
        Reads when the release's first file was uploaded, or nothing where
        the release holds no file.
        """
        return min((file.uploaded for file in self.urls), default=None)

    @classmethod
    def of(cls, name: str, version: str) -> Self:
        """
        Reads the release of the package `name` at `version`.
        """
        return cls.fetched(f"{name}/{version}/json")


def audit(argv: Sequence[str], cwd: Path | None = None) -> Any:
    """
    Runs the audit `argv` names, in `cwd` where one is given, and parses the
    JSON report it prints, reading an exit status of 1, which an audit gives
    on finding an advisory, as a finished report.

    Raises:
        CalledProcessError: Where the audit exits with any status but 0 and
                            the 1 it reports a finding with, as it does when
                            its advisory database is unreachable.
    """
    audited = run(argv, capture_output=True, cwd=cwd)
    if audited.returncode != 1:
        audited.check_returncode()

    return from_json(audited.stdout)
