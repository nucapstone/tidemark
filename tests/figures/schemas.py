"""
Pins the records the figures read, covering the coastline the site draws its
maps on and the one it ships.
"""

from tidemark.figures.schemas import Coastline


def test_the_coastline_reads_each_ring_the_site_draws(coastline: Coastline):
    """
    Asserts that the coastline holds each ring of the file the site draws
    its maps on, as longitude and latitude pairs in the order written.
    """
    assert [len(ring) for ring in coastline.root] == [4, 4]
    assert coastline.root[1][2] == (-67.5, 44.5)


def test_the_shipped_coastline_reads_as_closed_rings():
    """
    Asserts that the coastline the site ships reads through `Coastline` as
    rings that each close on the pair they open on, so a change to its shape
    fails the suite rather than `tidemark draw`.
    """
    assert all(
        len(ring) >= 4 and ring[0] == ring[-1] for ring in Coastline.shipped().root
    )
