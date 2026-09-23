"""
Pins the `data/` layout and the manifest contract, covering where each
source's directory resolves from any working directory, when `prepare`
empties a fetched directory, which request values it refuses, and what
`clean` leaves in place.
"""

from datetime              import date
from hypothesis            import example, given
from hypothesis.strategies import dictionaries, text
from json    import loads as from_json
from pandas  import Timestamp
from pathlib import Path
from pytest  import Config, TempPathFactory, mark, param, raises

from tidemark.storage.cache import Source, Store


@mark.parametrize("source", list(Source))
def test_directories_resolve_under_the_repository_data_root(
    pytestconfig : Config,
    source       : Source
):
    """
    Asserts that each source's directory sits under the repository's
    `data/`, named for the source, when a store takes the root it resolves
    for itself.
    """
    assert Store().directory(source) == pytestconfig.rootpath / "data" / source


def test_clean_leaves_only_the_provided_files(data: Store):
    """
    Asserts that `clean` removes every fetched directory and stray file
    under `data/`, leaving `data/provided/` and `.gitkeep` in place.
    """
    for name in [".gitkeep", "provided/survey.csv", "stray.txt", "swot/pass.nc"]:
        (data.root / name).parent.mkdir(exist_ok=True, parents=True)
        (data.root / name).touch()
    data.clean()

    left = {path.relative_to(data.root).as_posix() for path in data.root.rglob("*")}

    assert left == {".gitkeep", "provided", "provided/survey.csv"}


def test_clean_unlinks_a_linked_directory(
    data             : Store,
    tmp_path_factory : TempPathFactory
):
    """
    Asserts that `clean` removes a symlinked source directory as a link,
    leaving the files it points to in place.
    """
    external = tmp_path_factory.mktemp("external")
    (external / "pass.nc").touch()
    data.directory(Source.SWOT).symlink_to(external)
    data.clean()

    assert list(data.root.iterdir()) == []
    assert (external / "pass.nc").exists()


def test_prepare_empties_a_directory_without_a_manifest(data: Store, tmp_path: Path):
    """
    Asserts that `prepare` removes the files in a directory no manifest
    describes before writing its own.
    """
    (tmp_path / "stray.nc").touch()
    data.prepare(tmp_path, {"station": "8418150"})

    assert list(tmp_path.iterdir()) == [tmp_path / "manifest.json"]


def test_prepare_keeps_files_for_a_reordered_request(data: Store, tmp_path: Path):
    """
    Asserts that `prepare` treats a request with its keys in another order,
    at every depth, as the same request, keeping the files an earlier run
    wrote.
    """
    temporal = {"start": "2024-01-01", "stop": "2024-02-01"}
    data.prepare(tmp_path, {"station": "8418150", "temporal": temporal})
    (tmp_path / "pass.nc").touch()
    data.prepare(
        tmp_path,
        {"temporal": dict(reversed(temporal.items())), "station": "8418150"}
    )

    assert (tmp_path / "pass.nc").exists()


@mark.parametrize(
    "value",
    [
        param({"ssh_karin", "ssha_karin"}, id="set"),
        param(frozenset({"ssh_karin", "ssha_karin"}), id="frozenset"),
        param(object(), id="object")
    ]
)
def test_prepare_refuses_a_value_json_has_no_type_for(
    data     : Store,
    tmp_path : Path,
    value    : object
):
    """
    Asserts that `prepare` raises an error naming the field that holds a
    value JSON has no type for, leaving the files an earlier request wrote
    in place.
    """
    data.prepare(tmp_path, {"station": "8418150"})
    (tmp_path / "pass.nc").touch()

    with raises(TypeError, match="dict item 'variables'"):
        data.prepare(tmp_path, {"station": "8418150", "variables": value})

    assert (tmp_path / "pass.nc").exists()


def test_prepare_refuses_a_set_nested_in_the_request(data: Store, tmp_path: Path):
    """
    Asserts that `prepare` refuses a `set` nested inside the request,
    naming the top-level field that holds it, and creates no directory for a
    request it refuses.
    """
    directory = tmp_path / "swot"

    with raises(TypeError, match="dict item 'subset'"):
        data.prepare(
            directory,
            {"subset": {"variables": ["ssh_karin", {"ssha_karin"}]}}
        )

    assert not directory.exists()


def test_prepare_writes_the_request_as_the_manifest(data: Store, tmp_path: Path):
    """
    Asserts that `prepare` creates the directory with its parents and writes
    the request as JSON, a tuple as a list and a date or a timestamp as
    its `str`.
    """
    directory = tmp_path / "swot" / "SWOT_L2_LR_SSH_EXPERT_D"
    data.prepare(
        directory,
        {
            "box"   : (-71.2, 43.0, -66.8, 45.2),
            "start" : date(2024, 1, 1),
            "stop"  : Timestamp("2024-02-01", tz="UTC")
        }
    )

    assert from_json((directory / "manifest.json").read_text(encoding="utf-8")) == {
        "start" : "2024-01-01",
        "stop"  : "2024-02-01 00:00:00+00:00",
        "box"   : [-71.2, 43.0, -66.8, 45.2]
    }


def test_the_provided_directory_is_the_one_clean_keeps(data: Store):
    """
    Asserts that a store names the stakeholder's directory as the one
    `clean` leaves behind.
    """
    assert data.provided == data.root / "provided"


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
    store     = Store(root=directory)
    store.prepare(directory, first)
    (directory / "pass.nc").touch()
    store.prepare(directory, second)

    assert (directory / "pass.nc").exists() == (first == second)
