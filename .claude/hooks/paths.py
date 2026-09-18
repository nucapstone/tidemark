"""
Resolves the checkout a hook matches a written file against, expands a
written word into the absolute path it names, and maps that file to the rule
governing it, meaning a denial for any notebook and otherwise the advisory
of the first pattern its place matches, for the `files` and `bash` hooks.
It also names the directory each project skill's brief sits under, which the
`skills` hook reads.

The patterns sit beside the advisory text in `advice.toml`, under `rules`
for a path inside the repository and under `workspace` for one in the
untracked trees that sit beside a bare clone's worktrees.
"""

from os.path  import expandvars
from pathlib  import Path
from pydantic import BaseModel, Field

from hooks.protocol import Advice, Verdict


class Checkout(BaseModel, extra="forbid", frozen=True):
    """
    The repository checkout a hook resolves a written file against, whose
    `root` defaults to the checkout holding this module and whose remaining
    values derive from it.
    """

    root: Path = Field(default_factory=lambda: Checkout.repository())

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
    def workspace(self) -> Path | None:
        """
        Returns the directory holding every worktree of the bare clone, two
        levels above the root, and `None` for a checkout that is not one of
        those worktrees and so carries no parent-level material beside it.
        """
        return self.root.parents[1] if self.root.parent.name == "worktrees" else None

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
        Returns the verdict for writing the resolved `path`, reading
        the rules that match a whole path wherever it sits before those
        the repository declares, and those before the ones the workspace
        declares for a path sitting above the checkout.
        """
        advice = Advice.declared()

        if found := advice.matching(path, advice.anywhere):
            return found

        for root, rules in (
            (self.root, advice.rules),
            (self.workspace, advice.workspace)
        ):
            if root and path.is_relative_to(root):
                return advice.matching(path.relative_to(root), rules) or Verdict()

        return Verdict()
