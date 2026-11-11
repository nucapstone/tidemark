"""
Pins the `tidemark excerpt` command, covering what it writes, what it
reports under `--check`, the published release it declines to record, and
the status each mode exits with.
"""

from common.cli         import invoke
from common.granules    import kin, listed, whole
from common.releases    import Releasing
from concurrent.futures import ThreadPoolExecutor
from importlib          import import_module
from importlib.metadata import version
from pathlib            import Path
from pytest             import MonkeyPatch, mark
from unittest.mock      import MagicMock

from tidemark.analysis.pipeline.config import Variant
from tidemark.site.identity.terminal   import relative
from tidemark.sources.storage.store    import Fingerprint
from tidemark.sources.swot.example     import Example
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.samples     import Samples


def copying(live: Example, monkeypatch: MonkeyPatch):
    """
    Points `Example.computed` at `live`, so a test poses what a copy would
    hold without reading a fetched pass.
    """
    monkeypatch.setattr(
        Example,
        "computed",
        classmethod(lambda cls, catalog=None: live)
    )


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
@mark.usefixtures("excerpted", "shore")
def test_the_excerpt_command_exits_on_whether_the_copy_matches(
    dropped     : int,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark excerpt --check` exits zero when a copy matches
    the example the package ships and 1 when a sample has gone from it,
    printing a line naming the counts.
    """
    copying(Example(samples=Example.shipped().samples.slice(dropped)), monkeypatch)
    result = invoke("excerpt", "--check")

    assert result.code == dropped
    assert ("in a copy from the fetch" in result.output) == bool(dropped)


@mark.usefixtures("shore")
def test_the_excerpt_command_refuses_a_fetch_that_kept_no_sample(excerpted: Path):
    """
    Asserts that the command exits 1 over a clone that fetched no pass,
    printing a failure line that names the fetch to run and writing nothing,
    so a copy never empties the example the package ships.
    """
    before = (excerpted / "example.parquet").read_bytes()
    result = invoke("excerpt")

    assert result.code == 1
    assert result.reported.endswith(
        "holds no pass giving a height at any gauge · mise run data:fetch:swot"
    )
    assert (excerpted / "example.parquet").read_bytes() == before


@mark.usefixtures("shore")
def test_the_excerpt_command_closes_on_the_folder_it_wrote(
    excerpted   : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a copy closes on `Wrote` beside the folder holding the
    example, above the page that draws it.
    """
    copying(Example.shipped(), monkeypatch)
    monkeypatch.chdir(excerpted.parent)
    result = invoke("excerpt")

    assert result.output.split()[:2] == ["Wrote", relative(excerpted)]
    assert result.unwrapped.endswith("Read tidemark.fyi/methods/heights")


@mark.usefixtures("excerpted", "shore")
def test_the_excerpt_command_stages_each_part_before_it_copies(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the command brings the samples table up to date on one pool
    before copying, staging the Unsmoothed part a fetch kept.
    """
    table  = Samples.over()
    opened = MagicMock(wraps=ThreadPoolExecutor)
    table.unsmoothed.directory.mkdir(parents=True)
    part = whole(
        table.unsmoothed.directory
        / kin(listed(214)[0], Variant.UNSMOOTHED).name,
        variant = Variant.UNSMOOTHED
    )
    monkeypatch.setattr(import_module("tidemark.tooling.cli.excerpt"), "pool", opened)
    invoke("excerpt", "--check")

    opened.assert_called_once_with()
    assert table.tables == [table.table(part)]


@mark.usefixtures("shore")
def test_the_excerpt_command_writes_only_when_it_is_not_checking(
    excerpted   : Path,
    monkeypatch : MonkeyPatch,
    recorded    : Path
):
    """
    Asserts that a copy writes the samples it holds and closes on a ledger
    counting them, and that the check mode leaves the file as it found it.
    """
    samples = Example.shipped().samples.slice(1)
    before  = (excerpted / "example.parquet").read_bytes()

    copying(Example(samples=samples), monkeypatch)
    invoke("excerpt", "--check")

    assert (excerpted / "example.parquet").read_bytes() == before
    gauges = len(Example(samples=samples).stations)
    assert (
        f"example.parquet {len(samples):,} sample the passes at {gauges} gauges "
        "Read tidemark.fyi/methods/heights"
    ) in invoke("excerpt").unwrapped
    assert Example.shipped().samples.equals(samples)
    assert Origins.shipped().excerpt.keys() == {"l2/expert", "l2/unsmoothed"}
    assert Origins.shipped().releases == {"excerpt": version("tidemark")}


@mark.usefixtures("excerpted", "shore")
def test_the_excerpt_check_passes_at_a_later_version_than_the_record_names(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `tidemark excerpt --check` exits zero over a record naming
    a release older than the version the package carries.
    """
    copying(Example.shipped(), monkeypatch)
    Origins(releases=frozendict({"excerpt": "0.0.1"})).write()

    assert invoke("excerpt", "--check").code == 0


@mark.usefixtures("data", "excerpted")
def test_the_excerpt_check_names_each_recorded_part_the_store_lacks_before_copying(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `tidemark excerpt --check` exits 1 naming each part
    `parts.json` records for the pass that the store lacks, before it copies
    anything.
    """
    Origins(
        excerpt = frozendict(
            {
                "l2/unsmoothed": Fingerprint(
                    digests  = frozendict({"absent.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    ).write()
    monkeypatch.setattr(Example, "computed", None)
    result = invoke("excerpt", "--check")

    assert (result.code, "absent.nc" in result.reported) == (1, True)


@mark.usefixtures("data", "excerpted")
def test_the_excerpt_command_declines_to_record_a_published_release(
    monkeypatch : MonkeyPatch,
    recorded    : Path,
    released    : Releasing
):
    """
    Asserts that a copy exits 1 before copying anything where the release of
    the version the package carries has published, naming that release.
    """
    monkeypatch.setattr(Example, "computed", None)
    released(skipped=(version("tidemark"),))
    result = invoke("excerpt")

    assert (result.code, recorded.exists()) == (1, False)
    assert f"would record release {version('tidemark')}" in result.reported


@mark.usefixtures("data", "excerpted")
def test_the_excerpt_check_fails_on_a_published_release_lacking_the_parts(
    monkeypatch : MonkeyPatch,
    released    : Releasing
):
    """
    Asserts that `tidemark excerpt --check` exits 1 before copying anything
    where the release `parts.json` records has published and the record its
    tag holds names a part it does not, naming that release.
    """
    Origins(releases=frozendict({"excerpt": "0.0.1"})).write()
    tagged = Origins(
        excerpt = frozendict(
            {
                "l2/expert": Fingerprint(
                    digests  = frozendict({"a.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    )
    monkeypatch.setattr(Origins, "tagged", classmethod(lambda cls, tag: tagged))
    monkeypatch.setattr(Example, "computed", None)
    released(skipped=("0.0.1",))
    result = invoke("excerpt", "--check")

    assert (result.code, "records release 0.0.1" in result.reported) == (1, True)
