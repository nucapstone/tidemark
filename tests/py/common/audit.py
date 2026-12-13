"""
Holds `Copy`, a scratch copy of every file the audit's checks read apart
from the pages `docs:render` writes, in which a case edits one file before
running the check that reads it, and `Altered`, one such edit beside the
check run over the edited copy.
"""

from pathlib  import Path
from pydantic import BaseModel
from re       import subn
from tomllib  import loads
from typing   import ClassVar, Self

from tidemark.tooling.repo.checks import Check
from tidemark.tooling.repo.pins   import ParityCheck


class Altered(BaseModel, extra="forbid", frozen=True):
    """
    One edit to a file the audit reads, which replaces the first match of
    `pattern` in the file at `path` with `replacement`, beside the `check`
    run over the edited copy. A parity case names the `subject` of the pair
    it expects to differ, a case expecting a finding names the `message` the
    check reports, and a case expecting none names neither.
    """

    check       : type[Check]
    path        : str
    pattern     : str
    replacement : str
    message     : str | None = None
    subject     : str | None = None

    def differing(self, copy: Copy) -> set[str]:
        """
        Makes the edit in `copy`, then names the subject of each pair
        `check` finds differing there.
        """
        assert issubclass(
            self.check,
            ParityCheck
        ), f"{self.check.__name__} pairs nothing"
        copy.drift(self.path, self.pattern, self.replacement)
        return {pair.subject for pair in self.check().pairs if pair.findings}

    def reported(self, copy: Copy) -> str:
        """
        Makes the edit in `copy`, then joins the message of each finding
        `check` makes there, one per line.
        """
        copy.drift(self.path, self.pattern, self.replacement)
        return copy.scanned(self.check)

    @classmethod
    def reusing(cls, check: type[Check]) -> Self:
        """
        Poses a job calling a reusable workflow ahead of the gate job in
        `pages.yml`, which names no runner image and installs no tool subset
        of its own, for `check` to read past.
        """
        return cls(
            check       = check,
            path        = ".github/workflows/pages.yml",
            pattern     = r"\n  gate:\n",
            replacement = "\n  reused:\n    uses: $/.github/workflows/site.yml\n\n"
            "  gate:\n"
        )


class Copy(BaseModel, extra="forbid", frozen=True):
    """
    A scratch directory holding a copy of each file the audit's checks
    read apart from the pages `docs:render` writes, which the case runs its
    checks from.
    """

    files: ClassVar[tuple[str, ...]] = (
        ".github", ".mise/bin",
        ".mise/config.toml", ".mise/mise.lock",
        ".mise/tasks", "CITATION.cff",
        "LICENSE.md", "docs/.vitepress/lib/data/land.json",
        "docs/.vitepress/lib/rendered/bundled.json",
        "docs/.vitepress/lib/shared/drawing/schemas.ts",
        "docs/.vitepress/theme/tailwind/paint.css",
        "docs/assets",
        "docs/kit/package.json",
        "docs/package.json",
        "docs/pages/figures/network_map.svg",
        "docs/public/favicon.svg",
        "docs/public/licenses",
        "docs/public/mise",
        "pyproject.toml",
        "src/tidemark/site/citations/tables/licenses.toml",
        "src/tidemark/site/citations/tables/references.bib",
        "src/tidemark/tooling/cli/__init__.py",
        "tests/site/package.json"
    )
    """
    The files and directories the checks read beside the license texts,
    relative to the checkout.
    """

    root: Path

    def drift(self, path: str, pattern: str, replacement: str):
        """
        Replaces the first match of `pattern` in the copy of `path`, failing
        where the file carries no match, so a case whose pattern has gone
        stale fails rather than passing over an unchanged file.
        """
        copied        = self.root / path
        edited, count = subn(
            pattern,
            replacement,
            copied.read_text(encoding="utf-8"),
            count = 1
        )
        assert count == 1
        copied.write_text(edited, encoding="utf-8")

    @classmethod
    def made(cls, checkout: Path, root: Path) -> Self:
        """
        Copies each of `files` from `checkout` into `root`, beside each
        license text the manifest's `license-files` matches there, keeping
        the mode of each so a task file stays executable.
        """
        licensed = loads(
            (checkout / "pyproject.toml").read_text(encoding="utf-8")
        )["project"]["license-files"]
        texts = [
            path.relative_to(checkout)
            for pattern in licensed
            for path in checkout.glob(pattern)
        ]
        for name in [*cls.files, *texts]:
            (root / name).parent.mkdir(exist_ok=True, parents=True)
            (checkout / name).copy(root / name, preserve_metadata=True)
        return cls(root=root)

    def scanned(self, check: type[Check]) -> str:
        """
        Runs `check` over the copy and joins the message of each finding it
        makes, one per line.
        """
        return "\n".join(finding.message for finding in check().scan())
