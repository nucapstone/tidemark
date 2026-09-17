"""
Pins that every advisory in `advice.toml` carries no em-dash and no
semicolon and names every path and flag in backticks, the writing rules a
pattern can decide without reading context, and that each one is reachable,
meaning some payload actually produces it.

The reachability cases are what a refactor breaks silently. Three defects
reached the build before any of them existed, each one a rule that stopped
firing while every other test stayed green.
"""

from common.hooks import ROOT, bash, edit, session, skill, tool_call
from importlib    import import_module
from pathlib      import Path
from pytest       import mark, param
from re           import search, sub

from hooks.protocol import ADVICE, Verdict
from hooks.route    import ROUTES

MATCHED = {rule["advice"] for table in ("rules", "workspace") for rule in ADVICE[table]}
SOURCE  = "".join(map(Path.read_text, (ROOT / ".claude" / "hooks").glob("*.py")))
TOKENS  = r"\S/\S|\.(json|md|py|toml|ya?ml)\b|(?<![\w-])--?[A-Za-z]"

REPOSITORY = {
    "commit"       : bash("git commit -m x", ROOT),
    "config"       : edit(ROOT / "pyproject.toml", "Edit"),
    "hooks"        : edit(ROOT / ".claude/settings.json", "Edit"),
    "instructions" : edit(ROOT / ".claude/CLAUDE.md", "Edit"),
    "published"    : edit(ROOT / "docs/index.md", "Edit"),
    "python"       : edit(ROOT / "src/tidemark/cache.py", "Edit"),
    "session"      : session("startup"),
    "skill"        : skill("build"),
    "tasks"        : edit(ROOT / ".mise/tasks/py/test", "Edit"),
    "workflows"    : edit(ROOT / ".github/workflows/ci.yml", "Edit")
}
DENIALS = {
    "enter-worktree" : tool_call("EnterWorktree", {}),
    "notebook"       : edit(ROOT / "draft.ipynb", "Edit"),
    "pathspec"       : bash("git checkout main -- README.md", ROOT),
    "push"           : bash("git push --force", ROOT),
    "shallow"        : bash("git fetch --depth=1", ROOT),
    "stash"          : bash("git stash pop", ROOT)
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
        for key in ADVICE[table]
    ]


def test_every_advisory_and_denial_has_a_reachability_case():
    """
    Pins that the cases below cover every key the table declares, so a new
    advisory cannot land without a payload proving something produces it.
    """
    covered = set(REPOSITORY) | set(ABOVE) | set(DENIALS)
    assert covered == set(ADVICE["context"]) | set(ADVICE["deny"])


@mark.parametrize(("table", "key"), entries())
def test_advice_backticks_paths_and_flags(key: str, table: str):
    """
    Pins that no path, file name, or flag appears outside a backticked span.
    """
    assert search(TOKENS, sub(r"`[^`]*`", "", ADVICE[table][key])) is None


@mark.parametrize(("table", "key"), entries())
def test_advice_carries_no_em_dash_or_semicolon(key: str, table: str):
    """
    Pins that no advisory joins clauses with an em-dash or a semicolon.
    """
    assert search(r"[—;]", ADVICE[table][key]) is None


@mark.parametrize(("table", "key"), entries())
def test_advice_is_returned_by_a_hook(key: str, table: str):
    """
    Pins that each advisory key is either named by a hook module or matched
    by a path rule, so none is left behind.
    """
    assert f'"{key}"' in SOURCE or key in MATCHED


def verdict(payload: dict) -> Verdict:
    """
    Returns the verdict the module `ROUTES` names for the payload's event
    and tool, so a case names a payload rather than a hook.
    """
    route = (payload["hook_event_name"], payload.get("tool_name", ""))
    return import_module(f"hooks.{ROUTES[route]}").run(payload)


@mark.parametrize(("key", "payload"), sorted(REPOSITORY.items()))
def test_every_repository_advisory_is_reachable(key: str, payload: dict):
    """
    Pins that a payload naming a place inside the checkout still produces
    that place's advisory.
    """
    assert key in verdict(payload).advice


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
    assert key in verdict(edit(workspace / relative, "Edit")).advice


@mark.parametrize(("key", "payload"), sorted(DENIALS.items()))
def test_every_denial_is_reachable(key: str, payload: dict):
    """
    Pins that each forbidden operation is still denied. Three defects
    reached this build by making a denial unreachable while every other test
    stayed green, which is the failure this case exists to catch.
    """
    assert verdict(payload).deny == key
