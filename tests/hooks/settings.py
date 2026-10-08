"""
Pins how `.claude/settings.json` hands every hook event to the one routing
script and runs that script end to end through `/bin/sh` for each route,
the way Claude Code does, beside the skill it lists by its name alone and
the sandbox it runs every Bash command in, read through `Sandbox`, the
record the Bash hook matches excluded commands with. It also pins which
checkout the script starts the interpreter in for a payload, the environment
it starts it under, and the mise config pointing the advisory ledger and
matplotlib's font list at the repository's cache.
"""

from common.hooks       import Command, MISE, PACKAGE, Payload, ROOT, SCRATCH
from earthaccess.system import PROD
from importlib          import import_module
from json               import dumps
from os                 import environ
from pathlib            import Path
from pydantic_core      import from_json
from pytest             import MonkeyPatch, TempPathFactory, fixture, mark, param
from re                 import findall
from shutil             import copy2
from subprocess         import CompletedProcess, run
from tomllib            import loads
from urllib.parse       import urlsplit
from yaml               import safe_load_all

from hooks.paths    import Checkout
from hooks.protocol import Advice, Verdict
from hooks.sandbox  import Sandbox
from hooks.sweep    import Sweep

AMBIENT  = dict(environ)
COMMAND  = '"$CLAUDE_PROJECT_DIR/.claude/hooks/hook.sh"'
ROUTES   = Advice.declared().routes
SETTINGS = from_json((ROOT / ".claude" / "settings.json").read_text())
SANDBOX  = SETTINGS["sandbox"]
SAMPLES  = {
    ("PreToolUse", "Bash")          : Payload.bash("git push --force", ROOT),
    ("PreToolUse", "Edit")          : Payload.edit(ROOT / ".claude/CLAUDE.md"),
    ("PreToolUse", "EnterWorktree") : Payload.tool_call("EnterWorktree", {}),
    ("PreToolUse", "NotebookEdit")  : Payload.edit(ROOT / "nb.ipynb", "NotebookEdit"),
    ("PreToolUse", "Skill")         : Payload.skill("tighten", args="src/tidemark"),

    ("PreToolUse", "Write"): Payload.edit(
        ROOT / ".claude/docs/ci.md",
        "Write"
    ),

    ("SessionStart", ""): Payload.session(),

    ("Stop", ""): Payload(
        {"hook_event_name": "Stop", "session_id": "s1"}
    ),

    ("UserPromptExpansion", ""): Payload.slash("deliver")
}
SCRIPT  = PACKAGE / "hook.sh"
STUB    = "#!/bin/sh\npwd\nenv\n"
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


@fixture(scope="module")
def stand_in(tmp_path_factory: TempPathFactory) -> Path:
    """
    Builds a checkout that `provisioned` fills, with a package directory
    inside it, once for every case below, none of which changes it, so
    a case reads which checkout the script names and what it hands over
    without starting the hooks.
    """
    holder = provisioned(tmp_path_factory.mktemp("checkout"))
    (holder / "src" / "tidemark").mkdir(parents=True)
    run(["git", "init", "--quiet", str(holder)], check=True)

    return holder


def groups() -> list[tuple[str, dict]]:
    """
    Lists each hook group in `.claude/settings.json` beside its event.
    """
    return [
        (event, group)
        for event, entries in SETTINGS["hooks"].items()
        for group in entries
    ]


def hook(payload: Payload, *, launch: Path = ROOT) -> tuple[int, dict | None]:
    """
    Runs the routing command over `payload` through `/bin/sh` for a session
    launched in `launch`, and returns its exit status beside the reply it
    printed, if any.

    It hands the script the scratch directory the `environment` fixture
    owns, so the `Stop` and `SessionStart` routes sweep that directory and
    never the machine's own `/tmp`.
    """
    result = spawned(
        ["/bin/sh", "-c", COMMAND],
        payload,
        CLAUDE_PROJECT_DIR = str(launch),
        HOOKS_SCRATCH_DIR  = environ["HOOKS_SCRATCH_DIR"]
    )

    return result.returncode, from_json(
        result.stdout
    ) if result.stdout.strip() else None


def launched(payload: Payload, holder: Path, /, **env: str) -> list[str]:
    """
    Captures what the stand-in interpreter printed when the routing script
    copied into `holder` started it for `payload`, meaning the directory it
    started in and then one line per variable in its environment.

    Args:
        payload : The payload the script reads from standard input.
        holder  : A checkout from `stand_in`, holding a copy of the script.
        env     : Variables laid over the environment the script inherits.
    """
    script = holder / ".claude" / "hooks" / "hook.sh"

    return spawned([str(script)], payload, **env).stdout.splitlines()


def provisioned(checkout: Path) -> Path:
    """
    Provisions `checkout` with a copy of the routing script, a link to
    the repository's `.mise` config, and a stand-in for its interpreter at
    `.venv/bin/python`, which prints the directory it starts in and then
    its environment, so a case reads what the script hands over without the
    hooks behind it.

    Returns:
        `checkout`, once provisioned.
    """
    hooks       = checkout / ".claude" / "hooks"
    interpreter = checkout / ".venv" / "bin" / "python"

    for folder in (hooks, interpreter.parent):
        folder.mkdir(parents=True)

    copy2(SCRIPT, hooks)
    (checkout / ".mise").symlink_to(ROOT / ".mise")
    interpreter.write_text(STUB)
    interpreter.chmod(0o755)

    return checkout


def resolved(payload: Payload, holder: Path, /) -> str:
    """
    Reads the directory the routing script copied into `holder` starts the
    interpreter in for `payload`, which is the checkout it names.
    """
    return launched(payload, holder)[0]


def spawned(argv: list[str], payload: Payload, /, **env: str) -> CompletedProcess:
    """
    Runs `argv` over `payload` on standard input, under the environment
    this module captured at import with `env` laid over it, and returns the
    finished process.

    That environment is the one captured before the autouse isolation
    fixture replaces `HOME`, since a tool the script reaches through a mise
    shim, such as `jq` on a machine whose `/usr/bin` holds none, resolves
    under the developer's own home, and Claude Code runs a hook command in
    that same environment.
    """
    return run(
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
    the routed module builds in process.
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
    stand_in : Path
):
    """
    Pins that a payload worked on anywhere inside a checkout routes to that
    checkout's root, so a plain clone and a worktree each need no case of
    their own.
    """
    assert resolved(Payload.bash("ls", stand_in / inside), stand_in) == str(stand_in)


def test_the_build_skill_runs_through_the_skill_tool_by_its_name_alone():
    """
    Pins that the `build` skill sets no `disable-model-invocation`, so the
    `Skill` tool runs it inside a subagent a session launches, and that
    `.claude/settings.json` lists it to every session by its name alone.
    """
    front = next(safe_load_all((Checkout().skills / "build" / "SKILL.md").read_text()))
    assert (SETTINGS["skillOverrides"], "disable-model-invocation" in front) == (
        {"build": "name-only"},
        False
    )


def test_the_build_skill_writes_its_issue_as_a_named_argument():
    """
    Pins that the `build` skill declares `issue` as its one named argument
    and names `$ARGUMENTS` on one line alone, since Claude Code substitutes
    the whole argument string, flags included, wherever `$ARGUMENTS`
    appears.
    """
    text = (Checkout().skills / "build" / "SKILL.md").read_text()
    assert (
        next(safe_load_all(text))["arguments"],
        sum("$ARGUMENTS" in line for line in text.splitlines())
    ) == (["issue"], 1)


def test_the_hook_task_never_fails_on_repository_state():
    """
    Pins that the hook task neither checks the lockfile nor syncs the
    environment, since a lockfile lagging its manifest would otherwise fail
    the hook, which `hook.sh` turns into a non-blocking error and so leaves
    every denial off until the relock lands.
    """
    command = Command.tasks()["hooks:hook"].run
    assert ("--no-sync" in command, "--locked" in command) == (True, False)


@mark.parametrize(
    ("name", "folder"),
    [
        param("HOOKS_STATE_DIR", "ledger", id="the-ledger-every-advisory-reads"),
        param("MPLCONFIGDIR", "matplotlib", id="the-font-list-kept-out-of-home")
    ]
)
def test_the_mise_config_routes_each_cache_under_the_repository(name: str, folder: str):
    """
    Pins that the mise config points `name` at its folder under the
    repository's cache, since the hooks repeat every advisory on every call
    when nothing sets `HOOKS_STATE_DIR`, and matplotlib writes its font
    list under the home directory, which the sandbox refuses, when nothing
    sets `MPLCONFIGDIR`.
    """
    assert MISE["env"][name] == f"{{{{config_root}}}}/.cache/{folder}"


@mark.parametrize(
    ("path", "ignored"),
    [
        param(".claude/settings.local.json", True, id="a-teammate-s-own-settings"),
        param(".mcp.json", True, id="a-teammate-s-own-servers"),
        param(".claude/settings.json", False, id="the-repository-s-settings")
    ]
)
def test_git_keeps_a_teammate_s_own_claude_code_files_out(path: str, ignored: bool):
    """
    Pins that git ignores the settings and the server list a teammate keeps
    for Claude Code beside the repository's, whose lists combine with the
    sandbox's, while it tracks the repository's own settings.
    """
    checked = run(["git", "check-ignore", "--quiet", path], check=False, cwd=ROOT)
    assert (checked.returncode == 0) is ignored


def test_the_project_gates_reach_the_tracked_hooks():
    """
    Pins that coverage measures the hook package and the formatter reads
    it, since the hooks are checked through the existing `🌊 CI` rows rather
    than through a row of their own.
    """
    manifest = loads((ROOT / "pyproject.toml").read_text())
    tasks    = ROOT / ".mise" / "tasks" / "py"

    assert (
        ".claude/hooks" in manifest["tool"]["coverage"]["run"]["source"],
        ".claude" in (tasks / "lint").read_text().split(),
        ".claude" in (tasks / "format").read_text().split()
    ) == (True, True, True)


@mark.parametrize(
    ("command", "outside"),
    [
        param(
            "gh issue view 133 --repo nucapstone/tidemark",
            True,
            id = "gh-reading-its-credential-from-the-keychain"
        ),
        param("git fetch origin", True, id="a-fetch-over-https"),
        param("git pull --ff-only", True, id="a-pull-over-https"),
        param("git push origin 12/gauge-catalog", True, id="a-push-over-https"),
        param("git ls-remote origin", True, id="a-remote-listing-over-https"),
        param(
            "git -C ~/Documents/Projects/tidemark/.bare fetch origin",
            False,
            id = "a-fetch-behind-a-directory-option"
        ),
        param("mise bump", True, id="the-bump-reading-a-milestone-through-gh"),
        param("mise run repo:bump", True, id="the-bump-by-its-full-name"),
        param("mise lift -- --try", True, id="the-lift-reading-releases-through-gh"),
        param("mise run lock:lift -- --write", True, id="the-lift-by-its-full-name"),
        param("mise run gha:sync:labels", True, id="the-label-sync-calling-gh"),
        param("mise run gha:sync:rulesets", True, id="the-ruleset-sync-calling-gh"),
        param(
            "mise run gha:save -- /tmp/tidemark-12-file.abc123/draft.md issue view 12",
            True,
            id = "the-task-saving-a-gh-read-to-a-file"
        ),
        param("mise serve", True, id="the-dev-server-a-browser-reaches"),
        param("mise run site:serve", True, id="the-dev-server-by-its-full-name"),
        param(
            "mise run data:browse",
            True,
            id = "the-experiment-viewer-a-browser-reaches"
        ),
        param(
            "mise x -- uv run --locked python -m http.server --bind 127.0.0.1 "
            "--directory /tmp/tidemark-12-graybeard-spec.abc123/tree/docs",
            True,
            id = "the-server-a-reviewer-opens-a-built-site-through"
        ),
        param("mise run data:login", True, id="the-login-writing-the-home-directory"),
        param(
            "mise run data:login:earthdata",
            True,
            id = "the-earthdata-login-once-the-login-splits"
        ),
        param(
            "mise run data:login:aviso",
            True,
            id = "the-aviso-login-once-the-login-splits"
        ),
        param(
            "git -C ~/Documents/Projects/tidemark/.bare branch -D 12/gauge-catalog",
            True,
            id = "a-branch-delete-rewriting-the-bare-clone-config"
        ),
        param(
            "git checkout 12/gauge-catalog",
            True,
            id = "a-checkout-replacing-a-file-under-claude"
        ),
        param(
            "git merge --no-ff --no-commit origin/main",
            True,
            id = "a-merge-replacing-a-file-under-claude"
        ),
        param("mise format", True, id="the-formatter-rewriting-the-hook-package"),
        param(
            "mise run workspace:link",
            True,
            id = "the-task-repointing-the-workspace-links"
        ),
        param(
            "git -C ~/Documents/Projects/tidemark/.bare worktree add "
            "-b 12/gauge-catalog ../worktrees/12-gauge-catalog origin/12/gauge-catalog",
            False,
            id = "a-worktree-add-the-sandbox-keeps-whatever-the-list-says"
        ),
        param("mise verify", False, id="the-full-sweep"),
        param("mise linkcheck --online", False, id="the-online-link-check"),
        param("mise -C ../main format", False, id="the-formatter-behind-an-option")
    ]
)
def test_the_sandbox_runs_outside_it_only_what_it_cannot_bound(
    command : str,
    outside : bool
):
    """
    Pins which commands run outside the sandbox, matching each against
    the `excludedCommands` patterns through `Sandbox`, which matches them
    the way a `Bash(...)` rule does, where `*` stands for any text and a
    trailing ` *` also matches the bare command.
    """
    assert Sandbox.declared().excludes(command.split()) is outside


def test_the_routing_script_hands_a_differing_checkout_to_its_hook_task(
    stand_in : Path,
    tmp_path : Path
):
    """
    Pins that a payload whose checkout carries a routing script other than
    this one reaches that checkout's hook task through mise on standard
    input, so a worktree at an older commit starts its hooks the way its own
    task does, and that a failure there still exits 1, since only an exit
    status of 2 blocks the call.
    """
    other = tmp_path / "older"
    stubs = tmp_path / "stubs"
    (other / ".claude" / "hooks").mkdir(parents=True)
    (other / ".claude" / "hooks" / "hook.sh").write_text("#!/bin/sh\n")
    (other / ".git").mkdir()
    stubs.mkdir()
    (stubs / "mise").write_text('#!/bin/sh\necho "$@"\ncat\nexit 2\n')
    (stubs / "mise").chmod(0o755)

    payload = Payload.bash("ls", other)
    handed  = spawned(
        [str(stand_in / ".claude" / "hooks" / "hook.sh")],
        payload,
        PATH = f"{stubs}:{AMBIENT['PATH']}"
    )

    assert (handed.returncode, handed.stdout.splitlines()) == (
        1,
        [f"-C {other} run --skip-tools hooks:hook", dumps(payload.body)]
    )


def test_the_routing_script_names_a_checkout_whose_git_entry_is_a_file(
    stand_in : Path,
    tmp_path : Path
):
    """
    Pins that a checkout holding a `.git` file rather than a directory is
    the one the script names, since every worktree of a bare clone takes
    that form.
    """
    worktree = provisioned(tmp_path / "worktree")
    (worktree / ".git").write_text(f"gitdir: {stand_in / '.git'}\n")
    (worktree / "src").mkdir()

    assert resolved(Payload.bash("ls", worktree / "src"), stand_in) == str(worktree)


def test_the_routing_script_reads_a_cwd_carrying_a_comma_or_a_brace(
    stand_in : Path,
    tmp_path : Path
):
    """
    Pins that a checkout whose path carries a comma or a brace is the one
    the script names, since the script reads the payload as JSON and those
    marks separate nothing inside a string.
    """
    working = provisioned(tmp_path / "gauges,{maine}")
    run(["git", "init", "--quiet", str(working)], check=True)

    assert resolved(Payload.bash("ls", working), stand_in) == str(working)


@mark.parametrize(
    "payload",
    [
        param(Payload.bash("ls", SCRATCH), id="a-cwd-outside-every-checkout"),
        param(Payload.tool_call("Bash", {"command": "ls"}), id="a-payload-with-no-cwd")
    ]
)
def test_the_routing_script_falls_back_to_the_checkout_it_sits_in(
    payload  : Payload,
    stand_in : Path
):
    """
    Pins that a payload naming no checkout routes to the one the script
    itself sits in, since the workspace root is outside every checkout.
    """
    assert resolved(payload, stand_in) == str(stand_in)


def test_the_routing_script_runs_as_a_posix_shell_script():
    """
    Pins the shebang and the executable bit the settings command depends on,
    since Claude Code runs the script by path and the script runs before the
    checkout that provisions an interpreter is known.
    """
    assert (
        SCRIPT.read_text().splitlines()[0],
        SCRIPT.stat().st_mode & 0o111
    ) == ("#!/bin/sh", 0o111)


def test_the_routing_script_sets_the_environment_the_mise_config_declares(
    stand_in: Path
):
    """
    Pins that the interpreter starts under every variable the mise config's
    `[env]` block declares, with `{{config_root}}` read as the checkout
    and each value replacing one the session already set, which is what
    `mise run` hands a task. The block's `_` table holds directives such as
    `_.path`, which name no variable and which the routing script's pattern
    skips, so the table is left out.
    """
    lines = launched(
        Payload.bash("ls", stand_in),
        stand_in,
        HOOKS_STATE_DIR = str(SCRATCH),
        PYTHONPATH      = str(SCRATCH)
    )
    declared = {name: value for name, value in MISE["env"].items() if name != "_"}
    started  = {
        name: value
        for name, _, value in (line.partition("=") for line in lines[1:])
        if name in declared
    }
    assert started == {
        name: value.replace("{{config_root}}", str(stand_in))
        for name, value in declared.items()
    }


def test_the_routing_script_starts_the_interpreter_without_uv():
    """
    Pins that the line starting `hooks.route` runs the checkout's own
    interpreter rather than reaching it through mise or uv, for the reason
    the hook task skips the lockfile check.
    """
    launch = next(
        line for line in SCRIPT.read_text().splitlines() if "hooks.route" in line
    )
    words = set(launch.split())

    assert ({"mise", "uv"} & words, ".venv/bin/python" in words) == (set(), True)


def test_the_sandbox_bounds_every_command_or_stops_claude_code():
    """
    Pins that `.claude/settings.json` runs every Bash command inside the
    sandbox, refuses a retry outside it, stops Claude Code at startup where
    the sandbox cannot start, and lets a command on macOS reach the trust
    service mise, lychee, and zizmor verify a certificate through, since
    each links Apple's Security framework.
    """
    assert (
        SANDBOX["enabled"],
        SANDBOX["allowUnsandboxedCommands"],
        SANDBOX["failIfUnavailable"],
        SANDBOX["enableWeakerNetworkIsolation"]
    ) == (True, False, True, True)


@mark.parametrize("shape", SHAPES)
def test_the_routing_script_reads_the_payloads_own_cwd(
    shape    : dict,
    stand_in : Path,
    tmp_path : Path
):
    """
    Pins that the script finds the session's own `cwd` whatever place it
    takes in the payload, and that a second one inside the tool input or
    quoted inside a string never stands in for it.

    The checkout named here is a second one the script does not sit in, so
    a reading that misses falls back to the checkout holding the script and
    the case fails, where a case naming this checkout would pass on that
    fallback alone.
    """
    working = provisioned(tmp_path / "elsewhere")
    run(["git", "init", "--quiet", str(working)], check=True)

    assert resolved(Payload(shape | {"cwd": str(working)}), stand_in) == str(working)


def test_the_sandbox_lets_a_command_write_the_scratch_the_sweep_clears(
    monkeypatch: MonkeyPatch
):
    """
    Pins that the sandbox lets a command write the directory the sweep
    clears, under the name this platform resolves `/tmp` to, which is
    `/private/tmp` on macOS.
    """
    monkeypatch.delenv("HOOKS_SCRATCH_DIR")
    assert str(Sweep.scratch()) in SANDBOX["filesystem"]["allowWrite"]


@mark.parametrize(
    "path",
    [
        param("/tmp", id="the-scratch-mktemp-makes-on-linux"),
        param("/private/tmp", id="the-scratch-mktemp-makes-on-macos"),
        param("~/.cache/uv", id="the-cache-uv-sync-fills"),
        param("~/.local/share/mise", id="the-tools-and-shims-mise-install-writes"),
        param("~/.local/state/mise", id="the-configs-mise-trust-records"),
        param("~/Library/Caches/mise", id="the-mise-cache-on-macos"),
        param("~/.cache/mise", id="the-mise-cache-on-linux"),
        param("~/Documents/Projects/tidemark/docs/unfiled", id="the-specs-file-moves"),
        param(
            "~/Documents/Projects/tidemark/worktrees",
            id = "the-worktrees-cleanup-removes"
        )
    ]
)
def test_the_sandbox_lets_a_command_write_each_path_a_run_writes_outside_it(path: str):
    """
    Pins each path outside the working directory that the fresh clone, the
    data tasks, and the skills write, under both names `/tmp` takes.
    """
    assert path in SANDBOX["filesystem"]["allowWrite"]


@mark.parametrize(
    "hosts",
    [
        param(
            {
                host
                for check in Command.checks().values()
                for host in findall(r"https://([\w.-]+)", check.run)
            },
            id = "each-service-a-doctor-check-reaches"
        ),
        param(
            {PROD.edl_hostname, urlsplit(PROD.cmr_base_url).hostname},
            id = "the-search-and-the-login-earthaccess-reaches"
        ),
        param(
            {
                host
                for lockfile in (".mise/mise.lock", "uv.lock")
                for host in findall(
                    r'(?:registry|url) = "https://([\w.-]+)',
                    (ROOT / lockfile).read_text()
                )
            },
            id = "each-host-a-lockfile-downloads-from"
        )
    ]
)
def test_the_sandbox_reaches_every_host_the_repository_declares(hosts: set[str]):
    """
    Pins that the sandbox's proxy passes every host the repository declares
    a service or a download at, meaning each host a doctor check reaches,
    the search and the login earthaccess reaches, and each registry and
    download the lockfiles name.
    """
    assert (bool(hosts), hosts.difference(SANDBOX["network"]["allowedDomains"])) == (
        True,
        set()
    )


@mark.parametrize(
    "host",
    [
        param("api.crossref.org", id="the-api-a-doi-request-redirects-to"),
        param("api.github.com", id="the-api-zizmor-audits-online-through"),
        param("api.osv.dev", id="the-advisories-uv-audit-reads"),
        param("api.waterdata.usgs.gov", id="the-api-serving-each-usgs-gauge"),
        param(
            "d176wrl3f7yqfo.cloudfront.net",
            id = "the-redirect-each-whole-pass-downloads-from"
        ),
        param("doi.org", id="the-resolver-a-citation-request-starts-at"),
        param("mise-versions.jdx.dev", id="the-release-data-mise-install-reads"),
        param("registry.npmjs.org", id="the-registry-bun-install-reads"),
        param(
            "release-assets.githubusercontent.com",
            id = "the-redirect-each-github-tool-downloads-from"
        ),
        param(
            "tds-odatis.aviso.altimetry.fr",
            id = "the-thredds-server-serving-the-level-3-product"
        )
    ]
)
def test_the_sandbox_reaches_each_host_a_run_reaches_that_no_file_declares(host: str):
    """
    Pins each host the fresh clone, `mise verify`, a fetch, or a citation's
    request reaches that no lockfile, doctor check, or earthaccess setting
    names.
    """
    assert host in SANDBOX["network"]["allowedDomains"]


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
