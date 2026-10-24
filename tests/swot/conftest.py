"""
Holds the fixtures the SWOT tests share, meaning `cores`, the pool the parts
a fetch keeps are settled on and the samples it writes are read on.
"""

from collections.abc    import Iterator
from concurrent.futures import ThreadPoolExecutor
from pytest             import fixture


@fixture
def cores() -> Iterator[ThreadPoolExecutor]:
    """
    Runs the cuts, the writes, and the reads a case sends on two threads,
    which serve the same calls a pool of processes does without starting
    any.
    """
    with ThreadPoolExecutor(2, thread_name_prefix="cores") as pool:
        yield pool
