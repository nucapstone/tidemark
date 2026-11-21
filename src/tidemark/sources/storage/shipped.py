"""
Holds `Shipped`, the files the package holds at one commit of a checkout,
which `Packs.at` and `Replay.trim` read a commit's own files through,
wherever that commit keeps them, beside `Worktrees`, the worktrees of
the clone a checkout belongs to, which `Release.cache` places the files a
release spans beside.
"""

from functools  import cache, cached_property
from pathlib    import Path, PurePosixPath
from pydantic   import BaseModel
from subprocess import run
from typing     import Self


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


class Worktrees(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The worktrees of the clone one checkout belongs to, as `git worktree
    list` names them, beside the folder holding the git directory they
    share.
    """

    paths: tuple[Path, ...]
    """
    The folder of each worktree that exists, in the order git lists them,
    leaving out a bare clone's own folder.
    """

    root: Path
    """
    The folder holding the git directory every worktree shares, which is
    the checkout itself in a plain clone and the folder above a bare one.
    """

    @classmethod
    @cache
    def read(cls, checkout: Path) -> Self:
        """
        Reads the worktrees of the clone holding `checkout` through `git
        rev-parse --git-common-dir` and `git worktree list --porcelain
        -z`, once for each checkout a process reads, where the clone has a
        worktree linked to it, as a `.git` file in place of the folder, or
        the `worktrees/` folder git keeps for each linked one, shows.

        Returns:
            Those worktrees, or `checkout` alone as both its worktree and
            its root where the clone links no worktree or git reads no clone
            there.
        """
        dot = checkout / ".git"
        if not (dot.is_file() or (dot / "worktrees").is_dir()):
            return cls(paths=(checkout,), root=checkout)

        common = run(
            ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output = True,
            cwd            = checkout,
            encoding       = "utf-8"
        )
        listed = run(
            ["git", "worktree", "list", "--porcelain", "-z"],
            capture_output = True,
            cwd            = checkout,
            encoding       = "utf-8"
        )

        if common.returncode or listed.returncode:
            return cls(paths=(checkout,), root=checkout)

        # `-z` ends each attribute on a NUL and each worktree on a second one.
        folders = [
            Path(lines[0].removeprefix("worktree "))
            for lines in (record.split("\0") for record in listed.stdout.split("\0\0"))
            if lines[0].startswith("worktree ") and "bare" not in lines
        ]

        return cls(
            paths = tuple(filter(Path.is_dir, folders)),
            root  = Path(common.stdout.strip()).parent
        )
