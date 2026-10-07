"""
Pins that the `site:linkcheck` task runs lychee with no network unless mise
read its `--online` flag, and hands lychee every other word mise read into
its variadic argument, without the flag itself.

Each case runs the task script from `docs/`, the directory its frontmatter
names, behind stand-ins for `node`, which prints the homepage and the base
the task reads, and for `lychee`, which prints each argument it receives on
a line of its own, with the `usage_` variables set as mise sets them, so no
case builds the site or reaches the network.
"""

from common.hooks import ROOT
from common.tasks import Placer
from os           import environ
from pytest       import mark, param
from subprocess   import run


@mark.parametrize(
    ("usage", "offline", "forwarded"),
    [
        param({}, "true", [], id="offline"),
        param({"usage_online": "true"}, "false", [], id="online"),
        param(
            {"usage_options": "--max-retries 2 'a b'"},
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
    usage     : dict[str, str]
):
    """
    Pins the value lychee's `--offline` takes and the words the task hands
    lychee ahead of what it checks, read from the variables mise sets for
    the flag and for the variadic argument.
    """
    placed('echo "https://tidemark.fyi /"\n', "node")
    placed('printf "%s\\n" "$@"\n', "lychee")

    words = run(
        [ROOT / ".mise/tasks/site/linkcheck"],
        capture_output = True,
        cwd            = ROOT / "docs",
        env            = environ | usage,
        text           = True
    ).stdout.splitlines()

    assert (
        f"--offline={offline}" in words,
        words[words.index("--root-dir") + 2 : words.index(".vitepress/dist")]
    ) == (
        True, forwarded
    )
