"""
Pins the `data/` layout and the manifest contract, covering where each
source's directory resolves from any working directory, when `prepare`
empties a fetched directory, and what `clean` leaves in place.
"""

from datetime              import date
from hypothesis            import example, given
from hypothesis.strategies import dictionaries, text
from inspect               import getfile
from json    import loads as from_json
from pathlib import Path
from pytest  import Config, MonkeyPatch, TempPathFactory, mark
from runpy   import run_path

from tidemark.cache import Source, clean, prepare


@mark.parametrize("name", ["coops", "gauges", "provided", "swot"])
def test_directories_resolve_under_the_repository_data_root(
    name         : str,
    pytestconfig : Config
):
    """
    Asserts that each source's directory sits under the repository's
    `data/`, named for the source.
    """
    assert Source(name).directory == pytestconfig.rootpath / "data" / name


def test_clean_leaves_only_the_provided_files(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts that `clean` removes every fetched directory and stray file
    under `data/`, leaving `data/provided/` and `.gitkeep` in place.
    """
    monkeypatch.setattr("tidemark.cache.data", tmp_path)
    for name in [".gitkeep", "provided/survey.csv", "stray.txt", "swot/pass.nc"]:
        (tmp_path / name).parent.mkdir(exist_ok=True, parents=True)
        (tmp_path / name).touch()
    clean()

    assert {path.relative_to(tmp_path).as_posix() for path in tmp_path.rglob("*")} == {
        ".gitkeep", "provided", "provided/survey.csv"
    }


def test_clean_unlinks_a_linked_directory(
    monkeypatch      : MonkeyPatch,
    tmp_path         : Path,
    tmp_path_factory : TempPathFactory
):
    """
    Asserts that `clean` removes a symlinked source directory as a link,
    leaving the files it points to in place.
    """
    external = tmp_path_factory.mktemp("external")
    (external / "pass.nc").touch()
    (tmp_path / "swot").symlink_to(external)
    monkeypatch.setattr("tidemark.cache.data", tmp_path)
    clean()

    assert list(tmp_path.iterdir()) == []
    assert (external / "pass.nc").exists()


def test_data_root_resolves_from_any_working_directory(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    tmp_path     : Path
):
    """
    Asserts that loading the module from another working directory still
    resolves `data/` to the repository's.
    """
    monkeypatch.chdir(tmp_path)

    # `run_path` re-executes the module with `tmp_path` as the working directory.
    assert run_path(getfile(Source))["data"] == pytestconfig.rootpath / "data"


def test_prepare_empties_a_directory_without_a_manifest(tmp_path: Path):
    """
    Asserts that `prepare` removes the files in a directory no manifest
    describes before writing its own.
    """
    (tmp_path / "stray.nc").touch()
    prepare(tmp_path, {"station": "8418150"})

    assert list(tmp_path.iterdir()) == [tmp_path / "manifest.json"]


def test_prepare_keeps_files_for_a_reordered_request(tmp_path: Path):
    """
    Asserts that `prepare` treats a request with its keys in another order,
    at every depth, as the same request, keeping the files an earlier run
    wrote.
    """
    temporal = {"start": "2024-01-01", "stop": "2024-02-01"}
    prepare(tmp_path, {"station": "8418150", "temporal": temporal})
    (tmp_path / "pass.nc").touch()
    prepare(
        tmp_path,
        {"temporal": dict(reversed(temporal.items())), "station": "8418150"}
    )

    assert (tmp_path / "pass.nc").exists()


def test_prepare_writes_the_request_as_the_manifest(tmp_path: Path):
    """
    Asserts that `prepare` creates the directory with its parents and writes
    the request as JSON, a tuple as a list and a date as its `str`.
    """
    directory = tmp_path / "swot" / "SWOT_L2_LR_SSH_EXPERT_D"
    prepare(directory, {"box": (-71.2, 43.0, -66.8, 45.2), "start": date(2024, 1, 1)})

    assert from_json((directory / "manifest.json").read_text(encoding="utf-8")) == {
        "start" : "2024-01-01",
        "box"   : [-71.2, 43.0, -66.8, 45.2]
    }


@example(first={"station": "8418150"}, second={"station": "8418150"})
@example(first={"station": "8418150"}, second={"station": "8413320"})
@given(first=dictionaries(text(), text()), second=dictionaries(text(), text()))
def test_a_fetched_file_survives_only_a_repeated_request(
    first            : dict[str, str],
    second           : dict[str, str],
    tmp_path_factory : TempPathFactory
):
    """
    Asserts that a file written after one request survives `prepare` for a
    second request exactly when the two requests are equal.
    """
    directory = tmp_path_factory.mktemp("cache")
    prepare(directory, first)
    (directory / "pass.nc").touch()
    prepare(directory, second)

    assert (directory / "pass.nc").exists() == (first == second)
