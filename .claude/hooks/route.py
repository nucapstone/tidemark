"""
Reads the JSON payload Claude Code writes to standard input as a `Request`,
routes it to the hook module for its event and tool, and prints that
module's reply, if any.

Every entry in `.claude/settings.json` runs this module through `hook.sh`,
which starts the checkout's own interpreter under the `[env]` block of
`.mise/config.toml`, where the `.pth` file `dev-mode-dirs` writes puts
`.claude` on the import path. The `[[routes]]` tables in `advice.toml` name
the module that handles each event and tool.
"""

from importlib import import_module
from json      import load
from sys       import stdin

from hooks.protocol import Advice, Request


def main():
    """
    Reads the payload and delivers the verdict of the module its event and
    tool route to, printing nothing for a call no module handles.
    """
    request = Request.parsed(load(stdin))

    if module := Advice.declared().routed(request):
        import_module(f"hooks.{module}").run(request).delivered(request)


if __name__ == "__main__":
    main()
