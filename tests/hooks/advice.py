"""
Pins that every advisory in `advice.toml` carries no em-dash and no
semicolon and names every path and flag in backticks, the writing rules a
pattern can decide without reading context, and that each one is reachable,
meaning some payload produces it.

The reachability cases catch a rule that has stopped firing while every
other test stays green, which is the one way a change to the path rules or
the routing table goes unnoticed.
"""

from common.hooks import PACKAGE, Payload, ROOT
from pathlib      import Path
from pytest       import mark, param
from re           import search, sub

from drafts.rules   import banned, outside_code
from hooks.protocol import Advice

MATCHED = {
    rule.advice or rule.deny
    for rule in
        Advice.declared().anywhere
        + Advice.declared().rules
        + Advice.declared().workspace
}
SOURCE     = "".join(map(Path.read_text, PACKAGE.glob("*.py")))
TOKENS     = r"\S/\S|\.(json|md|py|toml|ya?ml)\b|(?<![\w-])--?[A-Za-z]"
REPOSITORY = {
    "commit"       : Payload.bash("git commit -m x", ROOT),
    "config"       : Payload.edit(ROOT / "pyproject.toml", "Edit"),
    "hooks"        : Payload.edit(ROOT / ".claude/settings.json", "Edit"),
    "instructions" : Payload.edit(ROOT / ".claude/CLAUDE.md", "Edit"),
    "published"    : Payload.edit(ROOT / "docs/pages/index.md", "Edit"),
    "python"       : Payload.edit(ROOT / "src/tidemark/storage/cache.py", "Edit"),
    "session"      : Payload.session("startup"),
    "skill"        : Payload.skill("build"),
    "tasks"        : Payload.edit(ROOT / ".mise/tasks/py/test", "Edit"),
    "typescript"   : Payload.edit(ROOT / "docs/.vitepress/config.ts", "Edit"),
    "workflows"    : Payload.edit(ROOT / ".github/workflows/ci.yml", "Edit")
}
DENIALS = {
    "enter-worktree" : Payload.tool_call("EnterWorktree", {}),
    "notebook"       : Payload.edit(ROOT / "draft.ipynb", "Edit"),
    "pathspec"       : Payload.bash("git checkout main -- README.md", ROOT),
    "push"           : Payload.bash("git push --force", ROOT),
    "shallow"        : Payload.bash("git fetch --depth=1", ROOT),
    "stash"          : Payload.bash("git stash pop", ROOT)
}
ABOVE = {
    "class"   : "docs/class/cadence.md",
    "unfiled" : "docs/unfiled/0.2/gauge-catalog.md"
}


def entries() -> list:
    """
    Returns one test parameter per advisory, naming its table and its key.
    """
    return [
        param(table, key, id=f"{table}.{key}")
        for table in ("context", "deny")
        for key in getattr(Advice.declared(), table)
    ]


def test_every_advisory_and_denial_has_a_reachability_case():
    """
    Pins that the cases below cover every key the table declares, so a new
    advisory cannot land without a payload proving something produces it.
    """
    covered = set(REPOSITORY) | set(ABOVE) | set(DENIALS) | {"entry"}
    assert covered == set(Advice.declared().context) | set(Advice.declared().deny)


def test_every_docs_path_an_advisory_cites_exists():
    """
    Pins that every `.claude/docs/` file an advisory points a session at is
    a file the repository carries, so a renamed reference fails here rather
    than sending a session to a page that is gone.
    """
    cited = {
        span
        for table in ("context", "deny")
        for text in getattr(Advice.declared(), table).values()
        for span in text.split("`")[1::2]
        if span.startswith(".claude/docs/") and span.endswith(".md")
    }
    assert [path for path in sorted(cited) if not (ROOT / path).is_file()] == []


@mark.parametrize(("table", "key"), entries())
def test_advice_backticks_paths_and_flags(key: str, table: str):
    """
    Pins that no path, file name, or flag appears outside a backticked span.
    """
    assert search(
        TOKENS,
        sub(r"`[^`]*`", "", getattr(Advice.declared(), table)[key])
    ) is None


@mark.parametrize(("table", "key"), entries())
def test_advice_carries_no_banned_mark_or_word(key: str, table: str):
    """
    Pins that no advisory joins clauses with an em-dash or a semicolon and
    that none says a word `writing-style.md` rules out, read through the
    same rules the draft lint holds a PR body to. A word or a mark named as
    the thing a rule discusses sits in backticks and clears the check.
    """
    assert banned(outside_code(getattr(Advice.declared(), table)[key])) == []


@mark.parametrize(("table", "key"), entries())
def test_advice_is_returned_by_a_hook(key: str, table: str):
    """
    Pins that each advisory key is either named by a hook module or matched
    by a path rule, so none is left behind.
    """
    assert f'"{key}"' in SOURCE or key in MATCHED


@mark.parametrize(("key", "payload"), sorted(REPOSITORY.items()))
def test_every_repository_advisory_is_reachable(key: str, payload: Payload):
    """
    Pins that a payload naming a place inside the checkout still produces
    that place's advisory.
    """
    assert key in payload.verdict().advice


@mark.parametrize(("key", "relative"), sorted(ABOVE.items()))
def test_every_parent_level_advisory_is_reachable(
    key       : str,
    relative  : str,
    workspace : Path
):
    """
    Pins that a payload naming a place in the untracked trees beside a bare
    clone's worktrees still produces that place's advisory.
    """
    assert key in Payload.edit(workspace / relative, "Edit").verdict().advice


def test_the_entry_advisory_is_reachable(workspace: Path):
    """
    Pins that a session whose workspace carries no `.claude` still produces
    the advisory naming what puts one there, the one advisory no path rule
    and no tool call reaches.
    """
    assert "entry" in Payload.session("startup").verdict().advice


@mark.parametrize(("key", "payload"), sorted(DENIALS.items()))
def test_every_denial_is_reachable(key: str, payload: Payload):
    """
    Pins that each forbidden operation is still denied, the failure a change
    to the parser or the path rules produces by making a denial unreachable
    while every other test stays green.
    """
    assert payload.verdict().deny == key
