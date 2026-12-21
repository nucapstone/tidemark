"""
Checks the arguments and order of the two linters in `site:lint`.
"""

from common.repo import ROOT
from pathlib     import Path
from pytest      import MonkeyPatch, mark, param
from subprocess  import run

pytestmark = mark.reads(".mise/tasks/site/lint")


@mark.parametrize(
    "status",
    [param(0, id="clean"), param(1, id="finding")]
)
def test_site_lint_runs_stylelint_only_after_one_clean_type_aware_pass(
    monkeypatch : MonkeyPatch,
    status      : int,
    tmp_path    : Path
):
    """
    Checks that Oxlint gets the full configuration, options, and source
    directories together, and that a finding stops the task.
    """
    binaries = tmp_path / "docs/node_modules/.bin"
    binaries.mkdir(parents=True)
    for name in ("oxlint", "stylelint"):
        stand = binaries / name
        stand.write_text(
            "#!/bin/sh\n"
            'echo "$0 $*" >> calls\n'
            f"exit {status if name == 'oxlint' else 0}\n"
        )
        stand.chmod(0o755)

    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    result = run([ROOT / ".mise/tasks/site/lint", "--fix"], cwd=tmp_path)
    calls  = (tmp_path / "calls").read_text().splitlines()

    assert result.returncode == status
    assert calls[0] == (
        "docs/node_modules/.bin/oxlint --config docs/.vitepress/config/.oxlintrc.json "
        "--format default --type-aware --fix docs/.vitepress tests/site "
        "docs/classroom/presentations docs/kit"
    )
    assert calls[1:] == ([] if status else [
        "docs/node_modules/.bin/stylelint --config "
        "docs/.vitepress/config/stylelint.json --formatter=string "
        "docs/{.vitepress/{lib,theme},kit}/**/*.css"
    ])
