"""
Holds `Shipped`, the files the package holds at one commit of a checkout,
which `Packs.at` and `Replay.trim` read a commit's own files through,
wherever that commit keeps them.
"""

from functools  import cached_property
from pathlib    import Path, PurePosixPath
from pydantic   import BaseModel
from subprocess import run


class Shipped(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The files one commit of a checkout holds under `src/tidemark/`, each
    found by its name through that commit's own tree, so a tag keeping a
    file in one folder and a tag keeping it in another read through one
    lookup.
    """

    checkout: Path
    """
    The checkout holding the commit.
    """

    ref: str = "HEAD"
    """
    The commit, by anything git resolves to one, such as a tag.
    """

    @cached_property
    def paths(self) -> dict[str, str]:
        """
        Lists each file the commit holds under `src/tidemark/`, its path
        below the checkout under its name, the last in the tree where files
        share one, and none where git cannot read the commit, as for a tag
        the checkout has not fetched.
        """
        listed = run(
            ["git", "ls-tree", "-r", "--name-only", self.ref, "--", "src/tidemark"],
            capture_output = True,
            cwd            = self.checkout,
            encoding       = "utf-8"
        )

        return {PurePosixPath(path).name: path for path in listed.stdout.splitlines()}

    def read(self, name: str) -> bytes:
        """
        Reads the file named `name` as the commit holds it, or nothing where
        the commit holds no such file.
        """
        if (path := self.paths.get(name)) is None:
            return b""

        return run(
            ["git", "show", f"{self.ref}:{path}"],
            capture_output = True,
            cwd            = self.checkout
        ).stdout
