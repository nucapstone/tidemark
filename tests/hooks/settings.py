"""
Pins how `.claude/settings.json` hands every hook event to the one routing
script, runs that script end to end through `/bin/sh` for each route, the
way Claude Code does, pins which checkout the script names for a payload,
and pins that the mise config points the advisory ledger at the repository's
cache.
"""

from common.hooks import MISE, PACKAGE, Payload, ROOT, SCRATCH
from importlib    import import_module
from json         import dumps, loads
from os           import environ
from pathlib      import Path
from pytest       import mark, param
from subprocess   import CompletedProcess, run as spawn
from tomllib      import loads as from_toml

from hooks.protocol import Advice, Verdict

AMBIENT = dict(environ)
COMMAND = '"$CLAUDE_PROJECT_DIR/.claude/hooks/hook.sh"'
ROUTES  = Advice.declared().routes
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
SCRIPT  = PACKAGE / "hook.sh"
WORKING = "<the directory the session works in>"
SHAPES  = [
    param(
        {"cwd": WORKING, "tool_input": {"command": "ls"}},
        id = "cwd-before-the-tool-input"
    ),
    param(
        {"tool_input": {"command": "ls", "cwd": str(SCRATCH)}, "cwd": WORKING},
        id = "cwd-after-the-tool-input"
    ),
    param(
        {"cwd": WORKING, "tool_input": {"command": "ls", "cwd": str(SCRATCH)}},
        id = "a-second-cwd-inside-the-tool-input"
    ),
    param(
        {"cwd": WORKING, "tool_input": {"content": f'"cwd": "{SCRATCH}"'}},
        id = "a-cwd-quoted-inside-a-string"
    )
]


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

    It takes `HOOKS_STATE_DIR` from the live environment, so the ledger it
    writes is the one the fixture owns rather than the repository's cache.
    """
    result = spawned(
        ["/bin/sh", "-c", COMMAND],
        payload,
        CLAUDE_PROJECT_DIR = str(launch),
        HOOKS_STATE_DIR    = environ["HOOKS_STATE_DIR"]
    )

    return result.returncode, loads(result.stdout) if result.stdout.strip() else None


def resolved(payload: Payload, stubs: Path) -> str:
    """
    Returns the checkout the routing script hands to mise for `payload`, run
    against a stand-in on `PATH` that prints the directory it was given, so
    the case reads the routing decision without the toolchain behind it.

    Args:
        payload : The payload the script reads from standard input.
        stubs   : A directory the stand-in is written into and run from.
    """
    stub = stubs / "mise"
    stub.write_text('#!/bin/sh\nprintf %s "$2"\n')
    stub.chmod(0o755)

    return spawned([str(SCRIPT)], payload, PATH=f"{stubs}:{AMBIENT['PATH']}").stdout


def spawned(argv: list[str], payload: Payload, /, **env: str) -> CompletedProcess:
    """
    Runs `argv` over `payload` on standard input, under the environment
    this module captured at import with `env` laid over it, and returns the
    finished process.

    That environment is the one captured before the autouse isolation
    fixture replaces `HOME`, since mise resolves the pinned interpreter and
    uv under the developer's own home and Claude Code runs a hook command in
    that same environment.
    """
    return spawn(
        argv,
        capture_output = True,
        env            = AMBIENT | env,
        input          = dumps(payload.body),
        text           = True,
        timeout        = 120
    )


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


@mark.parametrize(
    "inside",
    [
        param(".", id="the-checkout-root"),
        param(".claude/hooks", id="a-directory-inside-it"),
        param("src/tidemark", id="a-package-directory")
    ]
)
def test_the_routing_script_names_the_checkout_holding_the_payload(
    inside   : str,
    tmp_path : Path
):
    """
    Pins that a payload worked on anywhere inside a checkout routes to that
    checkout's root, so a plain clone and a worktree each need no case of
    their own.
    """
    assert resolved(Payload.bash("ls", ROOT / inside), tmp_path) == str(ROOT)


def test_the_hook_task_never_fails_on_repository_state():
    """
    Pins that the hook task neither checks the lockfile nor syncs the
    environment, since a lockfile lagging its manifest would otherwise fail
    the hook, which `.claude/settings.json` turns into a non-blocking error
    and so leaves every denial off until the relock lands.
    """
    command = MISE["tasks"]["hooks:hook"]["run"]
    assert ("--no-sync" in command, "--locked" in command) == (True, False)


@mark.parametrize(
    "payload",
    [
        param(Payload.bash("ls", SCRATCH), id="a-cwd-outside-every-checkout"),
        param(Payload.tool_call("Bash", {"command": "ls"}), id="a-payload-with-no-cwd")
    ]
)
def test_the_routing_script_falls_back_to_the_checkout_it_sits_in(
    payload  : Payload,
    tmp_path : Path
):
    """
    Pins that a payload naming no checkout routes to the one the script
    itself sits in, reached through the link that put the script where it
    was called from, since the workspace root is outside every checkout.
    """
    assert resolved(payload, tmp_path) == str(ROOT)


def test_the_mise_config_declares_the_ledger_directory():
    """
    Pins that the mise config points `HOOKS_STATE_DIR` at the repository's
    cache, since the hooks read that variable from the environment and
    repeat every advisory on every call when nothing sets it.
    """
    assert MISE["env"]["HOOKS_STATE_DIR"] == "{{config_root}}/.cache/ledger"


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


@mark.parametrize("shape", SHAPES)
def test_the_routing_script_reads_the_payloads_own_cwd(shape: dict, tmp_path: Path):
    """
    Pins that the script finds the session's own `cwd` whatever place it
    takes in the payload, and that a second one inside the tool input or
    quoted inside a string never stands in for it.

    The checkout named here is a second one the script does not sit in, so
    a reading that misses falls back to the checkout holding the script and
    the case fails, where a case naming this checkout would pass on that
    fallback alone.
    """
    working = tmp_path / "elsewhere"
    working.mkdir()
    spawn(["git", "init", "--quiet", str(working)], check=True)

    assert resolved(Payload(shape | {"cwd": str(working)}), tmp_path) == str(working)


def test_the_routing_script_reads_a_cwd_carrying_a_comma_or_a_brace(tmp_path: Path):
    """
    Pins that a checkout whose path carries a comma or a brace is the one
    the script names, since the script reads the payload as JSON and those
    marks separate nothing inside a string.
    """
    working = tmp_path / "gauges,{maine}"
    working.mkdir()
    spawn(["git", "init", "--quiet", str(working)], check=True)

    assert resolved(Payload.bash("ls", working), tmp_path) == str(working)


def test_the_routing_script_runs_as_a_posix_shell_script():
    """
    Pins the shebang and the executable bit the settings command depends on,
    since Claude Code runs the script by path and the script runs before it
    knows which checkout provisions an interpreter.
    """
    assert (
        SCRIPT.read_text().splitlines()[0],
        SCRIPT.stat().st_mode & 0o111
    ) == ("#!/bin/sh", 0o111)


def test_the_settings_command_runs_from_a_linked_workspace(tmp_path: Path):
    """
    Pins that the command `.claude/settings.json` declares still reaches the
    script and denies a forbidden call where `$CLAUDE_PROJECT_DIR` names a
    workspace holding a link to a checkout rather than a checkout itself,
    which is the arrangement a session started above the worktrees runs in.
    """
    entry = tmp_path / ".claude"
    entry.mkdir()
    (entry / "hooks").symlink_to(PACKAGE)

    payload = Payload.bash("git push --force", tmp_path)

    assert hook(payload, launch=tmp_path) == (
        0,
        payload.reply(Verdict(deny="push"))
    )
