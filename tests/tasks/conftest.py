"""
Holds the fixtures the task tests share, meaning `listed`, which answers the
read of every page of a GitHub listing a task makes through `gh`.
"""

from collections.abc   import Callable
from json              import dumps
from pytest            import fixture
from pytest_subprocess import FakeProcess
from task_io           import GhCall


@fixture
def listed(fp: FakeProcess) -> Callable[..., None]:
    """
    Answers the read of every page of a GitHub listing through `fp`.

    Returns:
        A function that registers the listing at a path as answering with
        the pages it is given, wrapped in one array as `--slurp` wraps them,
        and exiting with the status it is given.
    """

    def answer(path: str, *pages: list[dict], returncode: int = 0):
        """
        Registers the answer `gh` gives for the listing at `path`.
        """
        fp.register(
            GhCall.listing(path).argv,
            returncode = returncode,
            stdout     = dumps(pages)
        )

    return answer
