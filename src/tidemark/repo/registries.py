"""
Holds the records the `lock:lift` and `gha:roll` tasks read out of what
each manager and each audit reports, meaning `Published`, the latest release
`gh release view` names for a GitHub repository, `Tags`, the commit each of
its tags names as `git ls-remote` lists them, `Remote`, one version `mise
ls-remote` lists for a tool, `Pylock`, the lockfile `uv pip compile` writes
in the format PEP 751 sets out, `Vulnerability`, one advisory `uv audit`
reports, and `Advisory`, one advisory `bun audit` reports, beside `audit`,
which reads either audit's report. `Published` reads through `GhCall`
from `task_io`, which the editable install puts on the path, so the module
imports only inside a checkout.
"""

from collections.abc import Iterable, Sequence
from datetime        import datetime
from pathlib         import Path
from pydantic        import AliasPath, BaseModel, Field
from pydantic_core   import from_json
from subprocess      import check_output, run
from task_io         import GhCall
from tomllib         import loads
from typing          import Any, Self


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


class Distribution(BaseModel, extra="ignore", frozen=True):
    """
    One file of a release a PEP 751 lockfile pins, beside the time the index
    serving it names for its upload, where it names one.
    """

    uploaded: datetime | None = Field(default=None, validation_alias="upload-time")


class Published(BaseModel, extra="ignore", frozen=True):
    """
    The latest release a GitHub repository publishes, as `gh release view`
    describes it, which leaves out a draft and a prerelease.
    """

    published : datetime = Field(validation_alias="publishedAt")
    tag       : str      = Field(validation_alias="tagName")

    @classmethod
    def latest(cls, repository: str | None = None) -> Self:
        """
        Reads the latest release of `repository`, named as `owner/name`, or
        of the repository `gh` resolves where none is named.
        """
        return cls.model_validate(
            GhCall.of(
                "release",
                "view",
                "--json",
                "publishedAt,tagName",
                *["--repo", repository] if repository else []
            ).read()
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


class Tags(BaseModel, extra="forbid", frozen=True):
    """
    The commit each tag of a GitHub repository names, as `git ls-remote
    --tags` lists them, which follows an annotated tag's own object with the
    commit it names under the tag's name and `^{}`.
    """

    commits: dict[str, str]

    @classmethod
    def listed(cls, repository: str) -> Self:
        """
        Lists every tag `repository`, named as `owner/name`, carries.
        """
        listed = check_output(
            ["git", "ls-remote", "--tags", f"https://github.com/{repository}"],
            text = True
        )
        return cls(
            commits = {
                ref.removeprefix("refs/tags/").removesuffix("^{}"): commit
                for commit, ref in (line.split("\t") for line in listed.splitlines())
            }
        )

    def naming(self, commit: str) -> str:
        """
        Names `commit` by the longest tag carrying it, which is the most
        specific, or by the commit itself where no tag carries it.
        """
        return max(
            (tag for tag, named in self.commits.items() if named == commit),
            default = commit,
            key     = len
        )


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


class Locked(BaseModel, extra="ignore", frozen=True):
    """
    One release a PEP 751 lockfile pins, under the normalized name of its
    package, beside the source archive and the wheels it holds.
    """

    name    : str
    version : str
    sdist   : Distribution | None = None
    wheels  : list[Distribution]  = []

    @property
    def released(self) -> datetime | None:
        """
        Reads when the release's first file was uploaded, or nothing where
        no file names a time.
        """
        return min(
            (
                file.uploaded
                for file in (self.sdist, *self.wheels)
                if file and file.uploaded
            ),
            default = None
        )


class Pylock(BaseModel, extra="ignore", frozen=True):
    """
    The lockfile `uv pip compile --format pylock.toml` writes, in the format
    PEP 751 sets out, which names the time each file it pins was uploaded.
    """

    packages: list[Locked]

    @property
    def named(self) -> dict[str, Locked]:
        """
        Gathers every release under the normalized name of its package.
        """
        return {locked.name: locked for locked in self.packages}

    @classmethod
    def compiled(cls, requirements: Iterable[str], *flags: str) -> Self:
        """
        Resolves `requirements` for every platform through `uv pip compile`,
        passing it `flags` as well.
        """
        return cls.model_validate(
            loads(
                check_output(
                    [
                        "uv", "pip", "compile", "--format",
                        "pylock.toml", "--no-header", "--quiet", "--universal",
                        *flags,
                        "-"
                    ],
                    input = "\n".join(requirements),
                    text  = True
                )
            )
        )


def audit(argv: Sequence[str], cwd: Path | None = None) -> Any:
    """
    Runs the audit `argv` names, in `cwd` where one is given, and parses the
    JSON report it prints, reading an exit status of 1, which an audit gives
    on finding an advisory, as a finished report wherever it prints one.

    Raises:
        CalledProcessError: Where the audit exits with any status but 0 and
                            1, as `uv audit` does when its advisory database
                            is unreachable, or exits 1 printing no report,
                            as `bun audit` does then.
    """
    audited = run(argv, capture_output=True, cwd=cwd)
    if audited.returncode != 1 or not audited.stdout.strip():
        audited.check_returncode()

    return from_json(audited.stdout)
