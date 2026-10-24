"""
Pins `Planned`, one file of one level `tidemark fetch swot` has listed,
covering how the passes every file lacks are fetched at once.
"""

from common.granules    import around, aviso_path, listed, plan_of
from concurrent.futures import ThreadPoolExecutor
from pathlib            import Path
from pytest             import MonkeyPatch, mark
from threading          import Barrier

from tidemark.cli.plans       import Planned
from tidemark.pipeline.config import Level
from tidemark.swot.aviso      import AvisoPass, AvisoSubset
from tidemark.swot.schemas    import Named, Subset, Window


@mark.usefixtures("data")
def test_every_file_is_fetched_at_once(monkeypatch: MonkeyPatch):
    """
    Asserts that a fetch requests the passes of every file it is given
    at once, a Level 2 file's beside a Level 3 file's, each landing only
    once the other's request has started, and keeps each in its own file's
    directory.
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

    for plan in plans:
        plan.subset.prepare()

    with ThreadPoolExecutor(2) as cores:
        landed = {
            (plan.level, each.name, error)
            for plan, each, error in Planned.landed(cores, plans)
        }

    assert landed == {(Level.L2, granule.name, None), (Level.L3, found.name, None)}
    assert [plan.subset.passes for plan in plans] == [
        [subset.directory / granule.name],
        [aviso.directory / found.name]
    ]
