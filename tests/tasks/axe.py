"""
Pins that the `site:axe` task checks on Linux, through Playwright's own
dry run of `install-deps`, that the libraries the headless Chromium loads
are installed before it launches the browser, stopping with that dry run's
report and the two ways to install them where any is missing, and that it
skips the check on macOS.

Each case runs the task's body out of `.mise/tasks/site/axe` from a scratch
folder linking `node_modules/.bin/playwright-core` to a stand-in, which
answers the dry run with the report and the status the case gives, behind
stand-ins for `uname`, which names the case's system, and for `node`, which
prints a line in place of the browser's run, so no case installs or launches
a browser.
"""

from common.hooks import Command, ROOT
from common.tasks import Placer
from pathlib      import Path
from pytest       import mark, param

FIX = (
    "Install them through .mise/tasks/shipyard/Containerfile, which shipyard:serve "
    "builds its image from, or on a Linux machine of your own through `sudo "
    "node_modules/.bin/playwright-core install-deps chromium-headless-shell` run "
    "from docs/"
)
MISSING = ["Missing system dependencies (2):", "  libgbm1", "  libnss3"]


@mark.parametrize(
    ("system", "report", "status", "outcome"),
    [
        param(
            "Linux",
            ["All system dependencies are installed."],
            0,
            (0, ["launched"]),
            id = "linux-with-the-libraries"
        ),
        param("Linux", MISSING, 1, (1, [*MISSING, FIX]), id="linux-without-them"),
        param("Darwin", MISSING, 1, (0, ["launched"]), id="macos")
    ]
)
def test_the_task_checks_the_libraries_on_linux_before_launching(
    outcome  : tuple[int, list[str]],
    placed   : Placer,
    report   : list[str],
    status   : int,
    system   : str,
    tmp_path : Path
):
    """
    Pins the status the task exits with and what it prints, for the system
    `uname` names and the report and status Playwright's dry run gives.
    """
    placed(f"echo {system}\n", "uname")
    placed("echo launched\n", "node")
    stands = placed(
        '[ "$1" = install-deps ] || exit 0\n'
        + "".join(f"echo '{line}'\n" for line in report)
        + f"exit {status}\n",
        "playwright-core"
    )
    folder = tmp_path / "node_modules/.bin"
    folder.mkdir(parents=True)
    (folder / "playwright-core").symlink_to(stands / "playwright-core")

    ran = Command.read(ROOT / ".mise/tasks/site/axe").ran(tmp_path)

    assert (ran.returncode, ran.stdout.splitlines()) == outcome
