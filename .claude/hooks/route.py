"""
Reads the JSON payload Claude Code writes to standard input as a `Request`,
routes it to the hook module for its event and tool, and prints that
module's reply, if any.

Every entry in `.claude/settings.json` runs this module through `mise run
--skip-tools hooks:hook`, which puts `.claude` on the import path, and the
`[[routes]]` tables in `advice.toml` name the module that handles each event
and tool.
"""

from importlib import import_module
from json      import dumps, load
from sys       import stdin

from hooks.protocol import Advice, Request


def main():
    """
    Reads the payload, runs the module its event and tool route to, and
    prints the reply, printing nothing for a call no module handles.
    """
    request = Request.model_validate(load(stdin))

    if module := Advice.declared().routed(request):
        if reply := import_module(f"hooks.{module}").run(request).reply(request):
            print(dumps(reply))


if __name__ == "__main__":
    main()
