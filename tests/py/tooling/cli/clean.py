"""
Pins `tidemark clean`, which removes what the fetches wrote under `data/`.
"""

from common.cli             import invoke

from tidemark.sources.storage.store import Source, Store


def test_clean_empties_the_data_root(data: Store):
    """
    Asserts that `tidemark clean`, which the `data:clean` task runs, exits
    zero and removes a fetched directory from `data/`.
    """
    data.directory(Source.SWOT).mkdir()

    assert invoke("clean").code == 1
    assert data.directory(Source.SWOT).is_dir()
    assert invoke("clean", "--yes").code == 0
    assert list(data.root.iterdir()) == []
