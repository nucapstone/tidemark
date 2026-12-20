"""
Pins `Planned`, one file of one level `tidemark fetch swot` has listed,
covering how the passes every file lacks are fetched at once.
"""

from common.granules    import around, aviso_path, listed, plan_of
from concurrent.futures import ThreadPoolExecutor
from io                 import StringIO
from pathlib            import Path
from pytest             import MonkeyPatch, mark
from threading          import Barrier

from tidemark.site.identity.terminal import Screen
from tidemark.sources.swot.aviso     import AvisoPass, AvisoSubset
from tidemark.sources.swot.samples   import Samples
from tidemark.sources.swot.schemas   import Named, Subset, Window
from tidemark.tooling.cli            import terminal
from tidemark.tooling.cli.plans      import Planned


@mark.usefixtures("data")
def test_every_file_is_fetched_at_once(monkeypatch: MonkeyPatch):
    """
    Asserts that the command's fetch requests the passes of every file it
    is given at once, a Level 2 file's beside a Level 3 file's, each landing
    only once the other's request has started, and keeps each in its own
    file's directory.
    """
    meeting    = Barrier(2, timeout=5)
    subset     = around()
    aviso      = AvisoSubset(reach=subset.reach)
    (granule,) = listed(214)
    found      = AvisoPass.named(aviso_path(52, 270))

    def landing(named: Named, scratch: Path) -> Path:
        """
        Writes a stand-in part of `named` into `scratch` once the request of
        the other file's pass has started too.
        """
        meeting.wait()
        (part := scratch / named.name).write_bytes(b"part")

        return part

    monkeypatch.setattr(
        Subset,
        "downloaded",
        lambda self, crossing, granule, scratch: (
            landing(granule, scratch),
            Window(range(0), {})
        )
    )
    monkeypatch.setattr(Subset, "settled", lambda self, granule, path, window: path)
    monkeypatch.setattr(
        AvisoSubset,
        "downloaded",
        lambda self, found, scratch: (None, landing(found, scratch))
    )
    monkeypatch.setattr(AvisoSubset, "settled", lambda self, found, part, path: path)
    plans = [plan_of(subset, [granule]), plan_of(aviso, [found])]

    monkeypatch.setattr(AvisoSubset, "underived", lambda self, coastline: [])
    monkeypatch.setattr(
        Samples,
        "update",
        lambda self, cores: {path: 1 for fetch in self.fetches for path in fetch.passes}
    )
    console = terminal.console(file=StringIO())
    shown   = Screen(console=console, errors=console)

    with ThreadPoolExecutor(2) as cores:
        assert Planned.fetched(cores, plans, shown, Samples.over()) == []
    assert [plan.subset.passes for plan in plans] == [
        [subset.directory / granule.name],
        [aviso.directory / found.name]
    ]
