#!/usr/bin/env python3
# MISE description = "Attach each tar a directory holds to the draft that lacks it"
"""
Attaches the tars `tidemark pack` wrote to the draft release of one version,
as the `gha:attach` task, on the repository `gh` resolves, using the
runner's own interpreter and the `gh` it carries. `Attachment` reads the
draft carrying the version through `ListedRelease` and uploads through `gh
release upload` each file the directory holds that the draft does not carry
yet, so a rerun never replaces a file the draft already holds.
"""

from argparse    import ArgumentParser
from dataclasses import dataclass
from functools   import cached_property
from pathlib     import Path
from task_io     import GhCall, ListedRelease
from typing      import Self


@dataclass(frozen=True)
class Attachment:
    """
    The tars one directory holds and the version whose draft they attach to.
    """

    directory : Path
    version   : str

    @cached_property
    def draft(self) -> ListedRelease:
        """
        Finds the draft carrying the version on every page of the
        repository's release listing.

        Raises:
            SystemExit: Where no draft carries it, as once the release is
                        published, before anything is uploaded.
        """
        drafts = [
            release
            for release in ListedRelease.tagged(self.version)
            if not release.published
        ]
        if not drafts:
            raise SystemExit(
                f"No draft carries {self.version}, so mise run gha:attach attached "
                "nothing."
            )

        return drafts[0]

    def apply(self):
        """
        Uploads each file the directory holds that the draft does not carry
        under the same name, in the order of their names, printing a line
        for each file it uploads and for each it leaves.
        """
        for tar in sorted(self.directory.iterdir()):
            if tar.name in self.draft.attached:
                print(f"{self.version} already holds {tar.name}")
                continue

            GhCall.of("release", "upload", self.version, str(tar)).call()
            print(f"attached {tar.name} to {self.version}")

    @classmethod
    def read(cls) -> Self:
        """
        Reads the version and the directory from the command line, in that
        order.
        """
        parser = ArgumentParser(prog="gha:attach")
        parser.add_argument("version", help="The version of the draft release.")
        parser.add_argument("directory", help="The directory holding the tars.")
        given = parser.parse_args()

        return cls(directory=Path(given.directory), version=given.version)


if __name__ == "__main__":

    Attachment.read().apply()
