"""
Pins which Actions cache entries the prune task reports as superseded,
loading the task script and reading the records it returns for deletion.
"""

from collections.abc import Callable
from pytest          import CaptureFixture, MonkeyPatch, fixture, mark
from subprocess      import CompletedProcess
from types           import ModuleType


@fixture
def prune(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the prune task script.
    """
    return load_task(".mise/tasks/gha/prune.py")


@mark.parametrize(
    "records, superseded",
    [
        (
            [("uv-Linux-aaa", "2026-09-01"), ("uv-Linux-bbb", "2026-09-02")],
            ["uv-Linux-aaa"]
        ),
        (
            [("uv-Linux-bbb", "2026-09-02"), ("uv-Linux-aaa", "2026-09-01")],
            ["uv-Linux-aaa"]
        ),
        (
            [("uv-Linux-aaa", "2026-09-01")],
            []
        ),
        (
            [("uv-Linux-aaa", "2026-09-01"), ("uv-macOS-bbb", "2026-09-02")],
            []
        ),
        (
            [
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-aaa", "2026-09-01"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-bbb", "2026-09-02"),
                ("mise-v1-linux-x64-ubuntu24-2026.8.0-ccc", "2026-09-03")
            ],
            ["mise-v1-linux-x64-ubuntu24-2026.9.1-aaa"]
        ),
        (
            [("hashless", "2026-09-01"), ("hashless", "2026-09-02")],
            []
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01"),
                ("uv-Linux-bbb", "2026-09-02"),
                ("uv-Linux-ccc", "2026-09-03")
            ],
            ["uv-Linux-aaa", "uv-Linux-bbb"]
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01"),
                ("uv-Linux-bbb", "2026-09-04"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-ccc", "2026-09-02"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-ddd", "2026-09-03")
            ],
            ["mise-v1-linux-x64-ubuntu24-2026.9.1-ccc", "uv-Linux-aaa"]
        ),
        ([], [])
    ],
    ids = [
        "the older of two entries goes", "the listing order does not decide which goes",
        "a generation holding one entry keeps it",
        "two runners never share a generation",
        "a moved tool pin opens its own generation",
        "a key with no hash to strip is never deleted",
        "every entry but the newest of its generation goes",
        "each generation loses its own older entry",
        "an empty listing has nothing to supersede"
    ]
)
def test_superseded_keeps_the_newest_of_each_generation(
    prune      : ModuleType,
    records    : list[tuple[str, str]],
    superseded : list[str]
):
    """
    Asserts that the task returns every entry a newer one of the same
    generation replaces, and returns no entry whose generation is the newest
    or cannot be read.
    """
    entries = [
        {
            "createdAt"   : created,
            "id"          : index,
            "key"         : key,
            "sizeInBytes" : 1
        }
        for index, (key, created) in enumerate(records)
    ]

    assert [entry["key"] for entry in prune.superseded(entries)] == superseded


@mark.parametrize(
    "code, accepted, reported",
    [
        (0, True, "uv-Linux-aaa deleted, 11 bytes"),
        (1, False, "::warning::uv-Linux-aaa not deleted, HTTP 404: no such cache")
    ],
    ids = ["an accepted delete counts", "a refused delete reports what gh said"]
)
def test_delete_reports_whether_github_accepted_it(
    accepted    : bool,
    capsys      : CaptureFixture[str],
    code        : int,
    monkeypatch : MonkeyPatch,
    prune       : ModuleType,
    reported    : str
):
    """
    Asserts that a delete returns whether GitHub accepted it and prints the
    outcome, carrying the reason through on a refusal.
    """
    monkeypatch.setattr(
        prune,
        "run",
        lambda *_, **__: CompletedProcess([], code, "", "HTTP 404: no such cache")
    )

    assert prune.delete({"id": 7, "key": "uv-Linux-aaa", "sizeInBytes": 11}) is accepted
    assert reported in capsys.readouterr().out
