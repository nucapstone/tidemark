"""
Pins how `.claude/settings.json` hands every hook event to the one routing
command, runs that command end to end through `/bin/sh` and `mise run
--skip-tools hooks:hook` for each route, the way Claude Code does, and pins
that the mise config points the advisory ledger at the repository's cache.
"""

from common.hooks import PACKAGE, Payload, ROOT
from importlib    import import_module
from json         import dumps, loads
from os           import environ
from pathlib      import Path
from pytest       import mark
from subprocess   import run as spawn
from tomllib      import loads as from_toml

from hooks.protocol import Advice

AMBIENT = dict(environ)
ROUTES  = Advice.declared().routes
COMMAND = 'mise -C "$CLAUDE_PROJECT_DIR" run --skip-tools hooks:hook || exit 1'
SAMPLES = {
    ("PreToolUse", "Bash")          : Payload.bash("git push --force", ROOT),
    ("PreToolUse", "Edit")          : Payload.edit(ROOT / ".claude/CLAUDE.md", "Edit"),
    ("PreToolUse", "EnterWorktree") : Payload.tool_call("EnterWorktree", {}),
    ("PreToolUse", "NotebookEdit")  : Payload.edit(ROOT / "nb.ipynb", "NotebookEdit"),
    ("PreToolUse", "Skill")         : Payload.skill("tighten", args="src/tidemark"),
    ("PreToolUse", "Write")         : Payload.edit(
        ROOT / ".claude/docs/ci.md",
        "Write"
    ),
    ("SessionStart", "")            : Payload.session("startup"),
    ("UserPromptExpansion", "")     : Payload.slash("deliver", args="12")
}


def groups() -> list[tuple[str, dict]]:
    """
    Returns each hook group in `.claude/settings.json` beside its event.
    """
    wiring = loads((ROOT / ".claude" / "settings.json").read_text())["hooks"]
    return [(event, group) for event, entries in wiring.items() for group in entries]


def hook(payload: Payload, *, launch: Path = ROOT) -> tuple[int, dict | None]:
    """
    Runs the routing command over `payload` through `/bin/sh` for a session
    launched in `launch`, and returns its exit status beside the reply it
    printed, if any.

    The subprocess takes the environment this module captured at import,
    before the autouse isolation fixture replaces `HOME`, since mise
    resolves the pinned interpreter and uv under the developer's own home
    and Claude Code runs this command in that same environment. It takes
    `HOOKS_STATE_DIR` from the live environment instead, so the ledger it
    writes is the one the fixture owns rather than the repository's cache.
    """
    result = spawn(
        ["/bin/sh", "-c", COMMAND],
        capture_output = True,
        env            = AMBIENT | {
            "CLAUDE_PROJECT_DIR" : str(launch),
            "HOOKS_STATE_DIR"    : environ["HOOKS_STATE_DIR"]
        },
        input   = dumps(payload.body),
        text    = True,
        timeout = 120
    )
    return result.returncode, loads(result.stdout) if result.stdout.strip() else None


def test_every_hook_module_is_routed():
    """
    Pins that the modules `advice.toml` names are the modules that expose
    `run`.
    """
    names   = [path.stem for path in PACKAGE.glob("*.py")]
    modules = {name for name in names if hasattr(import_module(f"hooks.{name}"), "run")}
    assert (modules, set(SAMPLES)) == (
        {route.module for route in ROUTES},
        {(route.event, route.tool) for route in ROUTES}
    )


@mark.parametrize(
    "route",
    sorted((route.event, route.tool) for route in ROUTES),
    ids = lambda route: ":".join(filter(None, route))
)
def test_routing_command_replies_as_the_module_does(route: tuple[str, str]):
    """
    Pins that the command Claude Code runs exits zero and prints the reply
    the routed module renders in process.
    """
    payload = SAMPLES[route]
    assert hook(payload) == (0, payload.reply(payload.verdict()))


def test_routing_command_stays_silent_for_an_unrouted_call():
    """
    Pins that a tool no module handles exits zero and prints nothing.
    """
    assert hook(Payload.tool_call("Read", {})) == (0, None)


def test_settings_matchers_name_exactly_the_routed_tools():
    """
    Pins the tool matcher to the tools `advice.toml` routes, and every other
    event to no matcher at all.
    """
    matchers = {event: group.get("matcher", "") for event, group in groups()}
    assert (set(matchers.pop("PreToolUse").split("|")), set(matchers.values())) == (
        {route.tool for route in ROUTES if route.tool},
        {""}
    )


def test_settings_runs_one_command_for_every_routed_event():
    """
    Pins one group per routed event, each running the routing command.
    """
    events = sorted({route.event for route in ROUTES})
    wired  = sorted(
        (event, entry["command"])
        for event, group in groups()
        for entry in group["hooks"]
    )
    assert wired == [(event, COMMAND) for event in events]


def test_the_hook_task_never_fails_on_repository_state():
    """
    Pins that the hook task neither checks the lockfile nor syncs the
    environment, since a lockfile lagging its manifest would otherwise fail
    the hook, which `.claude/settings.json` turns into a non-blocking error
    and so leaves every denial off until the relock lands.
    """
    config  = from_toml((ROOT / ".mise" / "config.toml").read_text())
    command = config["tasks"]["hooks:hook"]["run"]
    assert ("--no-sync" in command, "--locked" in command) == (True, False)


def test_the_mise_config_declares_the_ledger_directory():
    """
    Pins that the mise config points `HOOKS_STATE_DIR` at the repository's
    cache, since the hooks read that variable from the environment and
    repeat every advisory on every call when nothing sets it.
    """
    config = from_toml((ROOT / ".mise" / "config.toml").read_text())
    assert config["env"]["HOOKS_STATE_DIR"] == "{{config_root}}/.cache/ledger"


def test_the_project_gates_reach_the_tracked_hooks():
    """
    Pins that coverage measures the hook package and the formatter reads
    it, since the hooks are checked through the existing `🌊 CI` rows rather
    than through a row of their own.
    """
    manifest = from_toml((ROOT / "pyproject.toml").read_text())
    tasks    = ROOT / ".mise" / "tasks" / "py"

    assert (
        ".claude/hooks" in manifest["tool"]["coverage"]["run"]["source"],
        ".claude" in (tasks / "check").read_text().split(),
        ".claude" in (tasks / "format").read_text().split()
    ) == (True, True, True)
