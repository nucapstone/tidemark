#!/usr/bin/env python3
# MISE description = "Create, refresh, or deny the draft for the manifest's version"
"""
Maintains the draft release for `pyproject.toml`'s `[project].version`
on every push to `main`, as the `gha:cut` task, using the runner's own
interpreter and the `gh` mise installs for the job. `Draft.maintain` creates
the draft where no release carries the version, refreshes its notes where
only a draft does, and fails the workflow run where a published release
does, emitting the path it took as one of `Cut`'s words. The created draft
and the refreshed one both record `main` as the place the tag will be
written, so the tag is written on whatever commit `main` holds when the
release is published, and both open their notes on the command replaying
the release.
"""

from dataclasses import dataclass
from functools   import cached_property
from sys         import stderr
from task_io     import Cut, EnvironmentFile, GhCall, ListedRelease, Manifest, picked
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
        return ListedRelease.tagged(self.version)

    @property
    def replayed(self) -> str:
        """
        Writes the line the notes open on, naming the one command that
        replays the release's data and site from a clone of its tag.
        """
        return (
            "Replay this release's data and site from a clone of its tag with "
            f"`tidemark replay {self.version}`."
        )

    def create(self) -> str:
        """
        Creates the draft carrying `replayed` above the notes GitHub
        generates, which `gh` appends to the notes it is given, and records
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
            "--notes",
            self.replayed,
            "--target",
            self.target
        ).output()

    @classmethod
    def declared(cls) -> Self:
        """
        Reads the release version `pyproject.toml` declares under
        `[project]`, stripping any PEP 440 `.devN` development suffix.
        """
        return cls(Manifest.read().release_version)

    def emit(self, *, state: Cut, url: str):
        """
        Appends the version, the path taken, and the URL to
        `$GITHUB_OUTPUT`, or prints them when it is unset.
        """
        EnvironmentFile.OUTPUT.write(
            [("version", self.version), ("state", state), ("url", url)]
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
            state = Cut.DENIED
            url   = published[0].html_url
            print(
                f"::error::{self.version} is already published, so run mise bump to "
                "move [project].version in pyproject.toml to the next release.",
                file = stderr
            )
        elif self.releases:
            state = Cut.REFRESHED
            url   = self.refresh()
        else:
            state = Cut.CREATED
            url   = self.create()

        self.emit(state=state, url=url)
        return state.status

    def refresh(self) -> str:
        """
        Writes `replayed` above the notes GitHub generates now onto the
        draft as its whole body, and records `main` as the place the tag
        will be written.

        Returns:
            The draft's URL as it stands after the write.
        """
        generated = GeneratedNotes.generated(self.version, self.target)

        return GhCall.of(
            "release",
            "edit",
            self.version,
            "--notes",
            f"{self.replayed}\n\n{generated.body}",
            "--target",
            self.target
        ).output()


@dataclass(frozen=True, kw_only=True)
class GeneratedNotes:
    """
    The notes GitHub generates for the draft's version, as its endpoint for
    generating a release's notes returns them.
    """

    body: str

    @classmethod
    def generated(cls, tag: str, target: str) -> Self:
        """
        Requests the notes GitHub would generate for a release of `tag`
        whose tag is written on `target`.
        """
        return picked(
            cls,
            GhCall.api(
                "releases/generate-notes",
                "-f",
                f"tag_name={tag}",
                "-f",
                f"target_commitish={target}"
            ).read()
        )


if __name__ == "__main__":

    raise SystemExit(Draft.declared().maintain())
