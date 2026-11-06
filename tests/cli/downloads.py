"""
Pins the `tidemark downloads` command, covering the count it prints for the
tar of AVISO's Level 3 product each release carries, whole or in pieces, the
release it leaves out carrying no such tar, and the failure it prints where
`gh` cannot read the releases.
"""

from common.cli        import invoke
from common.releases   import uploaded
from json              import dumps
from pytest            import mark, param
from pytest_subprocess import FakeProcess

TAR = "swot-l3-unsmoothed.tar.zst"


def registered(fp: FakeProcess, *views: tuple[str, list[dict[str, object]]]):
    """
    Answers the `gh release list` and the `gh release view` a read of the
    releases runs, each of `views` naming a release beside the files it
    carries.
    """
    fp.register(
        ["gh", "release", "list", fp.any()],
        stdout = dumps(
            [
                {"publishedAt": "2026-10-20T00:00:00Z", "tagName": tag}
                for tag, _ in views
            ]
        )
    )

    for tag, assets in views:
        fp.register(
            ["gh", "release", "view", tag, fp.any()],
            stdout = dumps(
                {
                    "assets"      : assets,
                    "publishedAt" : "2026-10-20T00:00:00Z",
                    "tagName"     : tag
                }
            )
        )


@mark.parametrize(
    ("assets", "row"),
    [
        param([uploaded(TAR, downloadCount=1234)], "1,234", id="whole"),
        param(
            [
                uploaded(f"{TAR}.1", downloadCount=7),
                uploaded(f"{TAR}.2", downloadCount=5)
            ],
            "7",
            id = "in-pieces"
        ),
        param([uploaded(TAR)], "0", id="uncounted")
    ]
)
def test_each_release_prints_how_many_times_its_tar_was_served(
    assets : list[dict[str, object]],
    fp     : FakeProcess,
    row    : str
):
    """
    Asserts that each release carrying the tar prints one row naming the
    count, its most served piece where the tar comes in pieces, and a
    release carrying another tar alone prints none.
    """
    registered(
        fp,
        ("1.2.0", assets),
        ("0.9.0", [uploaded("coops.tar.zst", downloadCount=99)])
    )

    result = invoke("downloads")

    assert result.code == 0
    assert f"1.2.0 {row} download {TAR}" in result.unwrapped
    assert "0.9.0" not in result.unwrapped


def test_a_read_gh_refuses_prints_one_failure_line(fp: FakeProcess):
    """
    Asserts that a listing `gh` refuses exits 1 on a line naming the tar and
    the login to check.
    """
    fp.register(
        ["gh", "release", "list", fp.any()],
        returncode = 1,
        stderr     = "HTTP 401"
    )

    result = invoke("downloads")

    assert result.code == 1
    assert "gh answered HTTP 401" in " ".join(result.errors.split())
    assert "gh auth status" in result.errors
