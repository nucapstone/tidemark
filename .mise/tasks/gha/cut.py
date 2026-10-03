#!/usr/bin/env python3
# MISE description = "Create, refresh, or deny the draft for the manifest's version"
"""
Maintains the draft release for `pyproject.toml`'s `[project].version`
on every push to `main`, as the `gha:cut` task, using the runner's own
interpreter and the `gh` it carries. `Draft.maintain` creates the draft
where no release carries the version, refreshes its notes where only a draft
does, and fails the workflow run where a published release does. The created
draft and the refreshed one both record `main` as the place the tag will
be written, so the tag is written on whatever commit `main` holds when the
release is published.
"""

from dataclasses import dataclass
from functools   import cached_property
from json        import dumps, loads
from sys         import stderr
from task_io     import EnvironmentFile, GhCall, Manifest
from typing      import ClassVar, Self


@dataclass(frozen=True)
class Draft:
    """
    The draft release of one version, which the task creates, refreshes,
    or denies, depending on what the repository's releases hold for that
    version.
    """

    target: ClassVar[str] = "main"
    """
    The branch the draft records as the place its tag will be written.
    """

    version: str

    @cached_property
    def releases(self) -> list[ListedRelease]:
        """
        Searches the repository's release listing for the version.

        Returns:
            Every release carrying it, in the order the listing returns
            them.
        """
        listing = GhCall.api(
            "releases",
            "--paginate",  # `gh` returns one page of 30 releases by default
            "--jq",
            # GitHub reports a release carrying no notes with a null body.
            f".[] | select(.tag_name == {dumps(self.version)}) "
            '| {body: (.body // ""), draft, url: .html_url}',
            method = "GET"
        ).lines()
        return list(map(ListedRelease.read, listing))

    def create(self) -> str:
        """
        Creates the draft carrying the notes GitHub generates and records
        `main` as the place its tag will be written.

        Returns:
            The draft's URL.
        """
        return GhCall.of(
            "release",
            "create",
            self.version,
            "--draft",
            "--generate-notes",
            "--target",
            self.target
        ).output()

    @classmethod
    def declared(cls) -> Self:
        """
        Reads the version `pyproject.toml` declares under `[project]`.
        """
        return cls(Manifest.read().version)

    def emit(self, *, state: str, url: str):
        """
        Appends the version, the path taken as `created`, `refreshed`, or
        `denied`, and the URL to `$GITHUB_OUTPUT`, or prints them when it
        is unset.
        """
        with EnvironmentFile.OUTPUT.opened() as output:
            print(
                f"version={self.version}",
                f"state={state}",
                f"url={url}",
                file = output,
                sep  = "\n"
            )

    def maintain(self) -> int:
        """
        Chooses among creating, refreshing, and denying the draft from what
        the repository's releases hold for the version, taking the deny path
        when a published release carries it and the refresh path when only a
        draft does.

        Emits the version, the path taken, and the URL of either the draft
        it wrote or the published release carrying the version, printing
        the denial to stderr as an annotation naming the version bump as
        the fix.

        Returns:
            Nonzero on the deny path, and zero on every other.
        """
        if published := [release for release in self.releases if release.published]:
            state = "denied"
            url   = published[0].url
            print(
                f"::error::{self.version} is already published, so run mise bump to "
                "move [project].version in pyproject.toml to the next release.",
                file = stderr
            )
        elif self.releases:
            state = "refreshed"
            url   = self.refresh(self.releases[0].body)
        else:
            state = "created"
            url   = self.create()

        self.emit(state=state, url=url)
        return 1 if state == "denied" else 0

    def refresh(self, body: str) -> str:
        """
        Writes the notes GitHub generates now onto the draft and records
        `main` as the place the tag will be written.

        The rewrite keeps whatever sits above the comment GitHub marks its
        generated notes with and replaces everything below it.

        Returns:
            The draft's URL as it stands after the write.
        """
        marker = "<!-- Release notes generated using configuration in "
        notes  = GhCall.api(
            "releases/generate-notes",
            "-f",
            f"tag_name={self.version}",
            "-f",
            f"target_commitish={self.target}",
            "--jq",
            ".body"
        ).output()
        return GhCall.of(
            "release",
            "edit",
            self.version,
            "--notes",
            body.partition(marker)[0] + notes,
            "--target",
            self.target
        ).output()


@dataclass(frozen=True, kw_only=True)
class ListedRelease:
    """
    One release carrying the draft's version, as the repository's release
    listing returns it.
    """

    body  : str
    draft : bool
    url   : str

    @property
    def published(self) -> bool:
        """
        Tells whether the release is published rather than a draft.
        """
        return not self.draft

    @classmethod
    def read(cls, line: str) -> Self:
        """
        Reads the release from one JSON line of the listing.
        """
        return cls(**loads(line))


if __name__ == "__main__":

    raise SystemExit(Draft.declared().maintain())
