"""
Declares `Sandbox`, the patterns `excludedCommands` lists in the `sandbox`
block of `.claude/settings.json`, which tells whether a command matches
one and whether a call runs an excluded command where Claude Code still
keeps the whole call inside the sandbox, the case `hooks.bash` returns the
`sandboxed` advisory for.
"""

from collections.abc import Sequence
from dataclasses     import dataclass
from fnmatch         import fnmatchcase
from functools       import cache
from json            import loads
from pathlib         import Path
from typing          import Self

from hooks.git     import Git
from hooks.options import program
from hooks.shell   import Launcher, Script


@dataclass(frozen=True)
class Sandbox:
    """
    The patterns `excludedCommands` lists, each written as the content of a
    `Bash(...)` permission rule, where `*` stands for any text and a pattern
    ending in ` *` also matches the command alone.
    """

    excluded: tuple[str, ...]

    @classmethod
    @cache
    def declared(cls) -> Self:
        """
        Reads the patterns from the `.claude/settings.json` beside the hook
        package, or none where the file sets no sandbox, once per process.
        """
        settings = Path(__file__).parent.with_name("settings.json")
        sandbox  = loads(settings.read_text(encoding="utf-8")).get("sandbox", {})

        return cls(tuple(sandbox.get("excludedCommands", ())))

    def excludes(self, args: Sequence[str]) -> bool:
        """
        Tells whether the command `args` spells, its words joined by single
        spaces, matches a pattern.
        """
        text = " ".join(args)
        return any(
            fnmatchcase(text, form)
            for pattern in self.excluded
            for form in (pattern, pattern.removesuffix(" *"))
        )

    def keeps(self, script: Script) -> bool:
        """
        Tells whether `script` runs an excluded command in a call the
        sandbox keeps inside it whatever the patterns say, meaning a call
        holding any of these:

        - An excluded command beside a command no pattern covers, a `cd`
          among them
        - An excluded command beside a shape `Script.shapes` names, such as
          a pipe, a redirection, or a command substitution
        - A `git` or `mise` command a pattern covers only once the global
          options ahead of its subcommand, such as `-C`, are left out
        """
        covered = [self.excludes(args) for args in script.commands]
        hidden  = any(
            not cover and self.excludes(bare(args))
            for args, cover in zip(script.commands, covered)
        )

        return hidden or any(covered) and (not all(covered) or bool(script.shapes))


def bare(args: tuple[str, ...]) -> tuple[str, ...]:
    """
    Leaves out the global options a `git` or `mise` command takes ahead of
    its subcommand, such as the `-C` naming the directory either runs in,
    and returns any other command as written.
    """
    match Git.from_argv(args), program(args[0]):
        case Git(args=rest, subcommand=subcommand), _: return ("git", subcommand, *rest)
        case None, "mise": return ("mise", *Launcher.known()["mise"].operands(args[1:]))
    return args
