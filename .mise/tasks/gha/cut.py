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

from contextlib  import nullcontext
from dataclasses import dataclass
from functools   import cached_property
from json        import dumps, loads as from_json
from os          import environ
from pathlib     import Path
from subprocess  import check_output
from sys         import stderr
from tomllib     import loads as from_toml
from typing      import Self


@dataclass(frozen=True)
class Draft:
    """
    The draft release of one version, which the task creates, refreshes,
    or denies, depending on what the repository's releases hold for that
    version.
    """

    version: str

    @cached_property
    def releases(self) -> list[dict]:
        """
        Searches the repository's release listing for the version.

        Returns:
            Every release carrying it, each with its `body`, `draft`, and
            `url`, in the order the listing returns them.
        """
        listing = self.gh(
            "api",
            "--method",
            "GET",
            "--paginate",  # `gh` returns one page of 30 releases by default
            "repos/{owner}/{repo}/releases",
            "--jq",
            # GitHub reports a release carrying no notes with a null body.
            f".[] | select(.tag_name == {dumps(self.version)}) "
            '| {body: (.body // ""), draft, url: .html_url}'
        )
        return list(map(from_json, listing.splitlines()))

    def create(self) -> str:
        """
        Creates the draft carrying the notes GitHub generates and records
        `main` as the place its tag will be written.

        Returns:
            The draft's URL.
        """
        return self.gh(
            "release",
            "create",
            self.version,
            "--draft",
            "--generate-notes",
            "--target",
            "main"
        )

    @classmethod
    def declared(cls) -> Self:
        """
        Reads the version `pyproject.toml` declares under `[project]`.
        """
        manifest = from_toml(Path("pyproject.toml").read_text(encoding="utf-8"))
        return cls(manifest["project"]["version"])

    def emit(self, *, state: str, url: str):
        """
        Appends the version, the path taken as `created`, `refreshed`, or
        `denied`, and the URL to `$GITHUB_OUTPUT`, or prints them when it
        is unset.
        """
        path = environ.get("GITHUB_OUTPUT")
        with open(path, "a", encoding="utf-8") if path else nullcontext() as output:
            print(
                f"version={self.version}",
                f"state={state}",
                f"url={url}",
                file = output,
                sep  = "\n"
            )

    @staticmethod
    def gh(*args: str) -> str:
        """
        Runs `gh` with `args`, raising on a nonzero status.

        Returns:
            Its stdout as text, with the surrounding whitespace removed.
        """
        return check_output(("gh", *args), text=True).strip()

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
        if published := [release for release in self.releases if not release["draft"]]:
            state = "denied"
            url   = published[0]["url"]
            print(
                f"::error::{self.version} is already published, so run mise bump to "
                "move [project].version in pyproject.toml to the next release.",
                file = stderr
            )
        elif self.releases:
            state = "refreshed"
            url   = self.refresh(self.releases[0]["body"])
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
        notes  = self.gh(
            "api",
            "repos/{owner}/{repo}/releases/generate-notes",
            "-f",
            f"tag_name={self.version}",
            "-f",
            "target_commitish=main",
            "--jq",
            ".body"
        )
        return self.gh(
            "release",
            "edit",
            self.version,
            "--notes",
            body.partition(marker)[0] + notes,
            "--target",
            "main"
        )


if __name__ == "__main__":

    raise SystemExit(Draft.declared().maintain())
