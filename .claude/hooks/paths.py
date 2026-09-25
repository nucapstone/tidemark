"""
Resolves the checkout a hook matches a written file against, expands a
written word into the absolute path it names, and maps that file to the rule
governing it, meaning a denial for any notebook and otherwise the advisory
of the first pattern its place matches, for the `files` and `bash` hooks.
It also names the directory each project skill's brief sits under, which the
`skills` hook reads.

The patterns sit beside the advisory text in `advice.toml`, under `anywhere`
for a whole path wherever it sits, under `rules` for a path inside this
checkout or a worktree beside it, and under `workspace` for one in the
untracked material that sits beside those worktrees.
"""

from dataclasses import dataclass, field
from os.path     import expandvars
from pathlib     import Path

from hooks.protocol import Advice, Verdict


@dataclass(frozen=True)
class Checkout:
    """
    The repository checkout a hook resolves a written file against, whose
    `root` defaults to the checkout holding this module and whose remaining
    values derive from it.
    """

    root: Path = field(default_factory=lambda: Checkout.repository())

    @property
    def entry(self) -> Path | None:
        """
        Locates the `.claude` directory at the workspace root, which a
        session started there reads its agents, settings, hooks, and skills
        from.

        Returns:
            That directory, or `None` for a checkout with no workspace above
            it.
        """
        return self.workspace / ".claude" if self.workspace else None

    @property
    def shared(self) -> Path:
        """
        Returns the tree a git call has to stay inside to count as reaching
        shared state, the workspace where one sits above this checkout and
        the checkout itself otherwise.
        """
        return self.workspace or self.root

    @property
    def skills(self) -> Path:
        """
        Returns the directory holding one folder per project skill, each
        carrying the `SKILL.md` a session loads when the skill runs.
        """
        return self.root / ".claude" / "skills"

    @property
    def trees(self) -> Path | None:
        """
        Returns the directory holding every worktree of the bare clone, and
        `None` for a checkout that is not one of them.
        """
        return self.root.parent if self.root.parent.name == "worktrees" else None

    @property
    def unlinked(self) -> bool:
        """
        Tells whether a workspace sits above this checkout while its
        `.claude` entry holds no `agents` or no `skills` directory, which
        leaves a session started there without its subagents or its skills.
        """
        return (entry := self.entry) is not None and not all(
            (entry / piece).is_dir() for piece in ("agents", "skills")
        )

    @property
    def workspace(self) -> Path | None:
        """
        Returns the directory that holds the bare clone, the worktrees, and
        the untracked material a session reaches beside them, and `None` for
        a checkout that is not one of those worktrees.
        """
        return self.trees.parent if self.trees else None

    @classmethod
    def repository(cls) -> Path:
        """
        Returns the checkout this module sits in, two levels above the
        package at `.claude/hooks/`, so a session launched in a worktree and
        one launched in a plain clone each resolve their own checkout.
        """
        return Path(__file__).resolve().parents[2]

    @staticmethod
    def resolve(cwd: Path, word: str | Path) -> Path:
        """
        Returns the absolute, normalized path `word` names from `cwd`, with
        a leading `~` and any `$VAR` expanded.
        """
        return (cwd / Path(expandvars(str(word))).expanduser()).resolve()

    def rule(self, path: Path) -> Verdict:
        """
        Returns the verdict for writing the resolved `path`, reading each
        set of rules in order and returning the first verdict one of them
        gives.

        The sets, in the order they are read:

        - The rules that match a whole path wherever it sits, which a
          notebook anywhere on the machine falls under
        - The rules the repository declares, matched against the worktree
          beside this checkout that holds the path, or against this
          checkout itself where no worktree beside it does
        - The rules the workspace declares, which cover the untracked
          material sitting beside every worktree
        """
        advice = Advice.declared()

        if found := advice.matching(path, advice.anywhere):
            return found

        for root, rules in (
            (self.sibling(path) or self.root, advice.rules),
            (self.workspace, advice.workspace)
        ):
            if root and path.is_relative_to(root):
                return advice.matching(path.relative_to(root), rules) or Verdict()

        return Verdict()

    def sibling(self, path: Path) -> Path | None:
        """
        Returns the worktree beside this checkout that holds `path`, and
        `None` for a path outside the directory holding every worktree or
        sitting directly in it rather than in one of them.
        """
        if not (trees := self.trees) or not path.is_relative_to(trees):
            return None

        parts = path.relative_to(trees).parts

        return trees / parts[0] if len(parts) > 1 else None
