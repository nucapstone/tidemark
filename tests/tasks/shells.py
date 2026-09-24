"""
Pins how each inline task in `.mise/config.toml` names the interpreter its
script runs under.
"""

from common.hooks import MISE


def test_every_script_an_inline_task_runs_opens_on_a_shebang():
    """
    Pins that an inline task spanning more than one line opens on a
    shebang, which mise reads the way it reads a file task's, whereas a
    body with none runs under `sh`, which is dash on Debian and Ubuntu and
    a POSIX-mode bash on macOS, so a script written for bash would behave
    differently on each.
    """
    assert [
        name
        for name, task in MISE["tasks"].items()
        if "\n" in task["run"].strip() and not task["run"].startswith("#!")
    ] == []
