"""
Pins the `tidemark draw` command, covering the map it writes and the path
it names.
"""

from common.cli import invoke
from pathlib    import Path
from pytest     import mark


@mark.usefixtures("coastline")
def test_the_draw_command_writes_the_network_map_and_names_it(figures: Path):
    """
    Asserts that `tidemark draw` exits zero, writes the network map under
    the figures directory, and prints the path it wrote from the repository
    root.
    """
    drew = invoke("draw")

    assert drew.code == 0
    assert drew.unwrapped == "Wrote docs/pages/figures/network_map.png"
    assert (figures / "network_map.png").read_bytes().startswith(b"\x89PNG")
