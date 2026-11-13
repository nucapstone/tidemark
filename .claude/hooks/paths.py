"""
Resolves the checkout a hook matches a written file against, expands
a written word into the path it names, and maps that file to the rule
governing it, meaning a denial for any notebook and otherwise the advisory
of the first pattern its place matches, for the `files` and `bash` hooks.
It also names the directory each project skill's brief sits under, which
the `skills` hook reads, and reads a build's log for the steps ahead of
its `/commit` that have not completed, which the `bash` and `skills` hooks
report.

The patterns sit beside the advisory text in `advice.toml`, under `anywhere`
for a whole path wherever it sits, under `rules` for a path inside this
checkout or a worktree beside it, and under `workspace` for one in the
untracked material that sits beside those worktrees.
"""

from contextlib  import suppress
from dataclasses import dataclass, field
from itertools   import takewhile
from json        import loads
from os.path     import expandvars
from pathlib     import Path
from re          import findall, match, search
from typing      import Self

from hooks.protocol import Advice, Handoff, Verdict

NUMBER = r"(?<![\w/#&])#(\d+)\b"


def unlinked(text: str) -> list[str]:
    """
    Names each `#N` in `text` written on a line carrying no `/pull/N` or
    `/issues/N` address for it, once each in the order the text reads. The
    hash has to follow no word character, slash, hash, or ampersand and lead
    straight into digits, which leaves out `owner/repo#N`, an HTML entity,
    and a Markdown heading's hashes.
    """
    return list(
        dict.fromkeys(
            f"`#{number}`"
            for line in text.splitlines()
            for number in findall(NUMBER, line)
            if not search(rf"/(?:issues|pull)/{number}\b", line)
        )
    )


@dataclass(frozen=True)
class Build:
    """
    What the log of one build records, where `mode` names how the build
    runs, or holds `None` where no log could be read, and `tasks` maps each
    step it keeps to that step's state, in the order the build runs them.
    """

    mode  : str | None     = None
    tasks : dict[str, str] = field(default_factory=dict, hash=False)

    @property
    def advisory(self) -> Verdict:
        """
        Builds the advisory naming each step `skipped` names, and an empty
        verdict where it names none.
        """
        return Verdict.naming(
            "skipped",
            [f"`{step}`" for step in self.skipped],
            "The log holds these steps open:"
        )

    @property
    def skipped(self) -> list[str]:
        """
        Names each step ahead of the one naming `/commit` that a `--no-user`
        build has not completed, and none for a build under any other mode.
        """
        return [
            task
            for task in takewhile(lambda task: "/commit" not in task, self.tasks)
            if self.mode == "no-user" and not self.tasks[task].startswith("completed")
        ]

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads the log at `path`, or returns a build naming no mode where it
        is absent, half-written, or not the shape a log takes.
        """
        with suppress(AttributeError, KeyError, OSError, TypeError, ValueError):
            log = loads(path.read_text(encoding="utf-8"))

            return cls(
                mode  = log.get("mode"),
                tasks = {each["task"]: each["state"] for each in log.get("tasks", [])}
            )

        return cls()


@dataclass(frozen=True)
class Checkout:
    """
    The repository checkout a hook resolves a written file against, whose
    `root` defaults to the checkout holding this module and whose remaining
    values derive from it.
    """

    root: Path = field(default_factory=lambda: Checkout.repository())

    @property
    def build(self) -> Build:
        """
        Reads the log of the issue whose number opens the name of the branch
        this checkout stands on, or returns a build naming no mode where it
        stands on no such branch or the issue has no log.
        """
        with suppress(OSError):
            head = (self.directory / "HEAD").read_text(encoding="utf-8")

            if issue := match(r"ref: refs/heads/(\d+)/", head):
                return Build.read(self.root / ".cache" / "build" / f"{issue[1]}.json")

        return Build()

    @property
    def directory(self) -> Path:
        """
        Locates this checkout's git directory. A worktree's `.git` is a
        file naming that directory, whereas a plain clone's `.git` is the
        directory.
        """
        dot = self.root / ".git"

        if dot.is_file():
            return self.root / dot.read_text(encoding="utf-8").partition(":")[2].strip()

        return dot

    @property
    def entry(self) -> Path | None:
        """
        Locates the `.claude` directory at the workspace root, whose links
        `workspace:link` writes for a session started there.

        Returns:
            That directory, or `None` for a checkout with no workspace above
            it.
        """
        return self.workspace / ".claude" if self.workspace else None

    @property
    def merging(self) -> bool:
        """
        Tells whether a merge is in progress in this checkout, meaning its
        git directory holds a `MERGE_HEAD`.
        """
        return (self.directory / "MERGE_HEAD").exists()

    @property
    def shared(self) -> Path:
        """
        Locates the tree a git call has to stay inside to count as reaching
        shared state, the workspace where one sits above this checkout and
        the checkout itself otherwise.
        """
        return self.workspace or self.root

    @property
    def skills(self) -> Path:
        """
        Locates the directory holding one folder per project skill, each
        carrying the `SKILL.md` a session loads when the skill runs.
        """
        return self.root / ".claude" / "skills"

    @property
    def trees(self) -> Path | None:
        """
        Locates the directory holding every worktree of the bare clone, or
        returns `None` for a checkout that is not one of them.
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
        Locates the directory that holds the bare clone, the worktrees, and
        the untracked material a session reaches beside them, or returns
        `None` for a checkout that is not one of those worktrees.
        """
        return self.trees.parent if self.trees else None

    @staticmethod
    def expanded(word: str | Path) -> Path:
        """
        Expands a leading `~` and any `$VAR` in `word` into the path it
        names, leaving a variable this process does not hold as written.
        """
        return Path(expandvars(str(word))).expanduser()

    @classmethod
    def holding(cls, path: Path) -> Self:
        """
        Finds the checkout holding `path`, the nearest directory at or above
        it carrying a `.git` entry, the way `hook.sh` finds the checkout a
        payload belongs to. A path outside every checkout is treated as a
        checkout rooted at itself, where no merge is in progress.
        """
        roots = [each for each in (path, *path.parents) if (each / ".git").exists()]
        return cls(root=roots[0] if roots else path)

    def linking(self, handoff: Handoff, path: Path, text: str) -> Verdict:
        """
        Builds the `links` advisory naming each number `unlinked` finds
        in `text`, where `path` is a Markdown file, or the temporary copy
        of one, in the workspace's `.cache/decisions/` or in the `handoff`
        folder, and an empty verdict for any other path.
        """
        queue = self.workspace / ".cache" / "decisions" if self.workspace else None

        if ".md" not in path.suffixes or path.parent not in {handoff.folder, queue}:
            return Verdict()

        return Verdict.naming("links", unlinked(text), "These numbers carry no link:")

    @classmethod
    def repository(cls) -> Path:
        """
        Locates the checkout this module sits in, two levels above the
        package at `.claude/hooks/`, so a session launched in a worktree and
        one launched in a plain clone each resolve their own checkout.
        """
        return Path(__file__).resolve().parents[2]

    @staticmethod
    def resolve(cwd: Path, word: str | Path) -> Path:
        """
        Resolves `word` from `cwd` into the absolute, normalized path it
        names once `expanded` reads it.
        """
        return (cwd / Checkout.expanded(word)).resolve()

    def rule(self, path: Path) -> Verdict:
        """
        Decides the verdict for writing the resolved `path`, reading each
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
        Finds the worktree beside this checkout that holds `path`, or
        returns `None` for a path outside the directory holding every
        worktree or sitting directly in it rather than in one of them.
        """
        if not (trees := self.trees) or not path.is_relative_to(trees):
            return None

        parts = path.relative_to(trees).parts

        return trees / parts[0] if len(parts) > 1 else None
