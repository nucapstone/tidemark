"""
Defines `audited`, the scratch copy of the files the repository audit reads,
which every module under `tests/repo/` runs a check over.
"""

from common.audit import Copy
from pathlib      import Path
from pytest       import Config, MonkeyPatch, fixture


@fixture
def audited(monkeypatch: MonkeyPatch, pytestconfig: Config, tmp_path: Path) -> Copy:
    """
    Copies into `tmp_path` every file the audit's checks read apart from
    the pages `docs:render` writes, then trusts that directory for mise and
    enters it. A check the case runs builds its `Tree` from that copy, which
    the case edits first.
    """
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(tmp_path))

    return Copy.made(pytestconfig.rootpath, tmp_path)
