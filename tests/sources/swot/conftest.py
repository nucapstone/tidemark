"""
Defines the fixtures the tests of the SWOT fetch and its samples table
share, each described where it is defined.
"""

from collections.abc    import Iterator
from common.granules    import around, listed
from concurrent.futures import ThreadPoolExecutor
from pytest             import fixture

from tidemark.analysis.pipeline.config import Variant
from tidemark.sources.storage.store    import Store
from tidemark.sources.swot.schemas     import Granule, Subset


@fixture
def cores() -> Iterator[ThreadPoolExecutor]:
    """
    Runs the cuts, the writes, and the reads a case sends on two threads,
    which serve the same calls a pool of processes does without starting
    any.
    """
    with ThreadPoolExecutor(2, thread_name_prefix="cores") as pool:
        yield pool


@fixture
def granules() -> list[Granule]:
    """
    Lists three passes of one cycle as the listing reads them.
    """
    return listed(214, 242, 270)


@fixture
def subset(data: Store) -> Subset:
    """
    Builds the manifest of a fetch kept around the Bar Harbor gauge,
    creating its directory under the test's own data root.
    """
    manifest = around()
    manifest.prepare()

    return manifest


@fixture
def smoothed(subset: Subset) -> Subset:
    """
    Builds the manifest of a fetch of the Unsmoothed file within the same
    reach, creating its directory under the test's own data root.
    """
    manifest = subset.beside(Variant.UNSMOOTHED)
    manifest.prepare()

    return manifest
