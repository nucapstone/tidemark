"""
Pins that `hooks.worktree` denies every `EnterWorktree` call.
"""

from common.hooks import ROOT, tool_call
from pytest       import mark

from hooks.protocol import Verdict
from hooks.worktree import run


@mark.parametrize(
    "tool_input",
    [{"name": "x"}, {"path": str(ROOT)}, {}],
    ids = ["by-name", "by-path", "empty"]
)
def test_worktree_denies_every_call(tool_input: dict):
    """
    Pins the denial whatever the call names.
    """
    assert run(tool_call("EnterWorktree", tool_input)) == Verdict(deny="enter-worktree")
