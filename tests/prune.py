"""
Pins which cache entries the prune task treats as replaced and how it
deletes one. The tests load the task script, pass it cache entries built in
memory, and replace the `run` function it calls, so no test runs `gh`.
"""

from collections.abc import Callable
from json            import dumps
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark
from runpy           import run_path
from subprocess      import CompletedProcess
from types           import ModuleType


@fixture
def prune(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the prune task script.
    """
    return load_task(".mise/tasks/gha/prune.py")


@mark.parametrize(
    "records, replaced_keys",
    [
        (
            [
                ("uv-Linux-bbb", "2026-09-01T17:48:52.000Z"),
                ("uv-Linux-aaa", "2026-09-01T04:12:09.000Z")
            ],
            ["uv-Linux-aaa"]
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-bbb", "2026-09-02T00:00:00.000Z")
            ],
            ["uv-Linux-aaa"]
        ),
        (
            [
                ("uv-Linux-bbb", "2026-09-02T00:00:00.000Z"),
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z")
            ],
            ["uv-Linux-aaa"]
        ),
        (
            [("uv-Linux-aaa", "2026-09-01T00:00:00.000Z")],
            []
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-macOS-bbb", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-aaa", "2026-09-01T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-bbb", "2026-09-02T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu24-2026.8.0-ccc", "2026-09-03T00:00:00.000Z")
            ],
            ["mise-v1-linux-x64-ubuntu24-2026.9.1-aaa"]
        ),
        (
            [
                ("hashless", "2026-09-01T00:00:00.000Z"),
                ("hashless", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-bbb", "2026-09-02T00:00:00.000Z"),
                ("uv-Linux-ccc", "2026-09-03T00:00:00.000Z")
            ],
            ["uv-Linux-aaa", "uv-Linux-bbb"]
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-bbb", "2026-09-04T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-ccc", "2026-09-02T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-ddd", "2026-09-03T00:00:00.000Z")
            ],
            ["mise-v1-linux-x64-ubuntu24-2026.9.1-ccc", "uv-Linux-aaa"]
        ),
        ([], [])
    ],
    ids = [
        "two entries saved on one day are ordered by time",
        "the older of two entries is deleted",
        "the order of the listing does not change which entry is deleted",
        "the only entry of a generation is kept",
        "entries from two runner operating systems form separate generations",
        "a different mise version starts a separate generation",
        "a key with no hash to remove is never deleted",
        "every entry but the newest of a generation is deleted",
        "each generation has its own older entry deleted",
        "nothing is deleted from an empty listing"
    ]
)
def test_replaced_returns_all_but_the_newest_entry_of_each_generation(
    prune         : ModuleType,
    records       : list[tuple[str, str]],
    replaced_keys : list[str]
):
    """
    Asserts that the task returns every entry that a newer entry of the same
    generation replaces, and never returns the newest entry of a generation
    or an entry whose key holds no hash to remove.
    """
    entries = [
        {
            "createdAt"   : created,
            "id"          : index,
            "key"         : key,
            "ref"         : "refs/heads/main",
            "sizeInBytes" : 1
        }
        for index, (key, created) in enumerate(records)
    ]

    assert [entry["key"] for entry in prune.replaced(entries)] == replaced_keys


def test_delete_runs_gh_cache_delete_with_the_entry_id(
    monkeypatch : MonkeyPatch,
    prune       : ModuleType
):
    """
    Asserts that deleting an entry runs `gh cache delete` with that entry's
    id.
    """
    commands: list[list[str]] = []

    def record(argv: list[str], **_) -> CompletedProcess[str]:
        """
        Appends the command it receives to `commands` and returns a finished
        process with exit status 0.
        """
        commands.append(argv)
        return CompletedProcess(argv, 0, "", "")

    monkeypatch.setattr(prune, "run", record)
    prune.delete(
        {
            "createdAt"   : "2026-09-01T04:12:09.000Z",
            "id"          : 7,
            "key"         : "k",
            "ref"         : "refs/heads/main",
            "sizeInBytes" : 11
        }
    )

    assert commands == [["gh", "cache", "delete", "7"]]


@mark.parametrize(
    "code, accepted, reported",
    [
        (0, True, "uv-Linux-aaa deleted, 11 bytes"),
        (1, False, "::warning::uv-Linux-aaa not deleted, HTTP 404: no such cache")
    ],
    ids = [
        "an accepted delete returns True",
        "a refused delete prints the error gh reported"
    ]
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
    Asserts that deleting an entry returns whether GitHub accepted the
    request and prints the result, including the error `gh` reported when
    GitHub refused it.
    """
    monkeypatch.setattr(
        prune,
        "run",
        lambda *_, **__: CompletedProcess([], code, "", "HTTP 404: no such cache")
    )

    assert prune.delete({"id": 7, "key": "uv-Linux-aaa", "sizeInBytes": 11}) is accepted
    assert reported in capsys.readouterr().out


def test_replaced_keeps_entries_saved_by_different_refs_apart(prune: ModuleType):
    """
    Asserts that an entry `main` saved is never replaced by a newer entry
    that another branch saved, even when their keys differ only in the hash
    at the end.
    """
    entries = [
        {
            "createdAt"   : "2026-09-01T00:00:00.000Z",
            "id"          : 1,
            "key"         : "uv-Linux-aaa",
            "ref"         : "refs/heads/main",
            "sizeInBytes" : 1
        },
        {
            "createdAt"   : "2026-09-02T00:00:00.000Z",
            "id"          : 2,
            "key"         : "uv-Linux-bbb",
            "ref"         : "refs/heads/14/warm-ci-caches",
            "sizeInBytes" : 1
        }
    ]

    assert prune.replaced(entries) == []


def test_running_the_task_lists_every_field_and_deletes_only_replaced_entries(
    capsys       : CaptureFixture[str],
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config
):
    """
    Asserts that running the task requests every field `Entry` declares from
    `gh cache list`, deletes only the entry that a newer entry of the same
    generation replaced, and prints how many entries it deleted and how many
    bytes that freed.
    """
    listing = [
        {
            "createdAt"   : "2026-09-01T00:00:00.000Z",
            "id"          : 1,
            "key"         : "uv-Linux-aaa",
            "ref"         : "refs/heads/main",
            "sizeInBytes" : 5
        },
        {
            "createdAt"   : "2026-09-02T00:00:00.000Z",
            "id"          : 2,
            "key"         : "uv-Linux-bbb",
            "ref"         : "refs/heads/main",
            "sizeInBytes" : 7
        }
    ]
    commands: list[list[str]] = []

    def record(argv: list[str], **_) -> CompletedProcess[str]:
        """
        Appends the command it receives to `commands` and returns a finished
        process whose output is the listing above when the command lists
        caches.
        """
        commands.append(argv)
        return CompletedProcess(argv, 0, dumps(listing) if "list" in argv else "", "")

    monkeypatch.setattr("subprocess.run", record)
    script = run_path(
        str(pytestconfig.rootpath / ".mise/tasks/gha/prune.py"),
        run_name = "__main__"
    )

    listed = commands[0]
    fields = listed[listed.index("--json") + 1].split(",")
    assert set(fields) == set(script["Entry"].__annotations__)
    assert commands[1:] == [["gh", "cache", "delete", "1"]]
    assert (
        capsys.readouterr()
              .out.endswith("1 of 1 replaced entries deleted, 5 bytes freed\n")
    )
