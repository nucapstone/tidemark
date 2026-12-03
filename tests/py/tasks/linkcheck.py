"""
Pins that the `site:linkcheck` task runs lychee with no network unless mise
read its `--online` flag, and hands lychee every other word mise read into
its variadic argument, without the flag itself.

Each case runs the task through `mise run`, which reads the words against
the task's usage spec, skipping the site build it depends on and the install
of each tool `.mise/config.toml` pins, behind stand-ins for `node`, which
prints the homepage and the base the task reads, and for `lychee`, which
prints each argument it receives on a line of its own, so no case builds the
site or reaches the network.
"""

from common.hooks import ROOT
from common.tasks import Placer
from pytest       import mark, param
from subprocess   import run

pytestmark = mark.reads(".mise")


@mark.parametrize(
    ("words", "offline", "forwarded"),
    [
        param([], "true", [], id="offline"),
        param(["--online"], "false", [], id="online"),
        param(
            ["--", "--max-retries", "2", "a b"],
            "true",
            ["--max-retries", "2", "a b"],
            id = "options-forwarded"
        )
    ]
)
def test_the_task_reads_its_online_flag_and_forwards_every_other_word(
    forwarded : list[str],
    offline   : str,
    placed    : Placer,
    words     : list[str]
):
    """
    Pins the value lychee's `--offline` takes and the words the task hands
    lychee ahead of what it checks, for the words `mise run` is given after
    the task's name.
    """
    placed('echo "https://tidemark.fyi /"\n', "node")
    placed('printf "%s\\n" "$@"\n', "lychee")

    printed = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "site:linkcheck", *words],
        capture_output = True,
        cwd            = ROOT,
        text           = True
    ).stdout.splitlines()

    assert (
        f"--offline={offline}" in printed,
        printed[printed.index("--root-dir") + 2 : printed.index(".vitepress/dist")]
    ) == (
        True, forwarded
    )
