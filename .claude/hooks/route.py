"""
Routes the JSON payload Claude Code writes to standard input to the hook
module for its event and tool, and prints that module's reply, if any.

Every entry in `.claude/settings.json` runs this module through `mise run
--skip-tools hooks:hook`, which puts `.claude` on the import path, and
`ROUTES` names the module that handles each event and tool.
"""

from importlib import import_module
from json      import dumps, load
from sys       import stdin

from hooks.protocol import render

ROUTES = {
    ("PreToolUse", "Bash")          : "bash",
    ("PreToolUse", "Edit")          : "files",
    ("PreToolUse", "EnterWorktree") : "worktree",
    ("PreToolUse", "NotebookEdit")  : "files",
    ("PreToolUse", "Skill")         : "skills",
    ("PreToolUse", "Write")         : "files",
    ("SessionStart", "")            : "session",
    ("UserPromptExpansion", "")     : "skills"
}


def main():
    """
    Reads the payload, runs the module its event and tool route to, and
    prints the reply, printing nothing for a call no module handles.
    """
    payload = load(stdin)
    key     = (payload.get("hook_event_name", ""), payload.get("tool_name", ""))
    if key not in ROUTES:
        return
    reply = render(payload, import_module(f"hooks.{ROUTES[key]}").run(payload))
    if reply is not None:
        print(dumps(reply))


if __name__ == "__main__":
    main()
