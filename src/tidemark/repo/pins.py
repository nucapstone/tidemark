"""
Holds the checks on what the repository pins, meaning `ParityCheck`, which
holds each pin and each shared declaration equal to the same value in every
other file that names it, and `LockCheck`, which holds each tool mise pins
to a full entry in `.mise/mise.lock` without reaching the network.
"""

from collections        import defaultdict
from collections.abc    import Iterator
from importlib.metadata import version
from packaging          import requirements
from pathlib            import Path
from re                 import fullmatch, search
from urllib.parse       import urljoin

from tidemark.figures.theme    import Theme
from tidemark.identity.schemas import DIGITS, Palette
from tidemark.repo.checks      import Check
from tidemark.repo.schemas     import Citation, Finding, Parity


class LockCheck(Check):
    """
    Every tool `.mise/config.toml` pins has an entry in `.mise/mise.lock`
    at that version, holding an address and a checksum for each platform the
    lockfile covers.

    This is the half of the lockfile's check `repo:audit` runs offline. The
    other half is the snapshot `lock:check` takes, which fails wherever a
    fresh `mise lock` writes the lockfile differently, as it does over an
    altered checksum, and puts the lockfile back afterwards.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Reads each pinned tool's entry at its pinned version, naming one
        that is missing and every platform the entry leaves without a `url`
        or a `checksum`.
        """
        locks     = self.tree.parsed(".mise/mise.lock")["tools"]
        platforms = sorted(
            {
                key.removeprefix("platforms.")
                for entries in locks.values()
                for entry in entries
                for key in entry
                if key.startswith("platforms.")
            }
        )

        for tool, pin in sorted(
            self.tree.tools.items()
        ):
            entry = next(
                (lock for lock in locks.get(tool, []) if lock["version"] == pin),
                None
            )
            if entry is None:
                yield Finding(message=f".mise/mise.lock locks no {tool} at {pin}")
                continue

            for platform in platforms:
                block = entry.get(f"platforms.{platform}", {})
                if absent := sorted({"checksum", "url"} - block.keys()):
                    yield Finding(
                        message = f".mise/mise.lock locks no {self.serial(absent)} "
                        f"for {tool} on {platform}"
                    )


class ParityCheck(Check):
    """
    Every cross-config pin and shared declaration agrees across its homes,
    the citation file and `LICENSE.md` included, and every package the site
    pins, the hatchling build requirement, and each build constraint names
    one version.

    The owners `.github/CODEOWNERS` assigns every path to are compared
    with the GitHub login the citation keeps as each author's alias, in the
    citation's order.

    The manifest's license is an expression naming the MIT license the code
    is under ahead of the SIL Open Font License the shipped faces are under,
    so the citation file's license is compared with that first term, and the
    title of `LICENSE.md` with the same term followed by `License`, which is
    SPDX's full name for the MIT license.

    The manifest's `requires-python` is compared with three values:

    - The `target-version` Prose formats for, which Prose reads from its own
      table alone
    - The summarize script's own `requires-python`
    - The major and minor of the `python` mise pins, which catches the
      interpreter moving above the floor, since uv's `only-system`
      preference already stops a uv command on one below it

    The site's coverage provider is compared with `vitest`, because the
    provider's peer range is that exact version and Bun installs a mismatch
    without failing, and the major of `@types/node` with the major of the
    `node` mise pins, so the types describe the runtime the site runs on.

    Each badge address is compared with the `Homepage` the manifest
    declares, the Coverage badge's against that address joined with
    `coverage.json`, the file the `🌊 Pages` workflow writes into
    `docs/public/` for the site build to copy to the root of the deployment.
    The `Documentation` address is compared with `Homepage` as well, both
    naming one address, which the site reads out of the manifest rather
    than restating.

    The color each README badge sets its pill in, for each glyph under
    `docs/assets/badges/`, is compared with Toronto as `Palette.shipped()`
    declares it, since shields.io takes that color as a hex the README
    spells out.

    Each width the chart theme's `Chrome` record declares is compared with
    the width `paint.ts` gives the mark it is named for, and the theme's
    plate width with the width `schemas.ts` gives a drawing's plate, because
    the theme writes those numbers in Python where the drawings write them
    in TypeScript. The runner image each job names is compared with the
    first job's across every workflow, and each third-party action's pin
    with the pin its first workflow step names.
    """

    @property
    def actions(self) -> list[Parity]:
        """
        Pairs the commit each later workflow step pins a third-party action
        to with the commit the first workflow step using that action pins,
        across every workflow and composite action.
        """
        homes = defaultdict(list)
        for path, step in self.tree.workflow_steps:
            action, _, pin = step.get("uses", "").partition("@")
            if pin:
                homes[action].append((path, pin))

        return [
            Parity(
                label   = f"{action} in {first} ↔ {home}",
                left    = pin,
                right   = repeat,
                subject = f"{action} pin"
            )
            for action, [(first, pin), *rest] in sorted(homes.items())
            for home, repeat in rest
        ]

    @property
    def badges(self) -> list[Parity]:
        """
        Pairs the color each README badge sets its pill in, one badge per
        glyph under `docs/assets/badges/`, with Toronto as the palette
        declares it.
        """
        toronto = Palette.shipped().colors["toronto"].removeprefix("#")

        return [
            Parity(
                label = f"{self.readme} {badge} badge color ↔ Palette toronto",
                left  = self.extract(
                    message = f"{self.readme} carries no {badge} badge color",
                    pattern = rf"{badge}\.svg[^\n]*?(?:-|color=)({DIGITS})\b",
                    text    = self.landing
                ),
                right   = toronto,
                subject = f"{badge} badge color"
            )
            for badge in sorted(
                glyph.stem for glyph in Path("docs/assets/badges").glob("*.svg")
            )
        ]

    @property
    def faces(self) -> list[Parity]:
        """
        Pairs the Fontsource package each face the chart theme's `Faces`
        record declares with the one `docs/package.json` pins under the same
        name, which the site loads the face from.
        """
        pinned = self.site

        return [
            Parity(
                label = f"src/tidemark/figures/theme.py Faces {kind} package ↔ "
                "docs/package.json",
                left    = face.package,
                right   = face.package if face.package in pinned else "no such package",
                subject = f"{kind} face package"
            )
            for kind, face in Theme().faces
        ]

    @property
    def landing(self) -> str:
        """
        Reads the README the manifest names, which every badge sits in.
        """
        return self.tree.read(self.readme)

    @property
    def pairs(self) -> list[Parity]:
        """
        Pairs each declaration with the one it has to equal.
        """
        project  = self.tree.pyproject["project"]
        homepage = self.tree.homepage
        citation = Citation.read(self.tree)
        authors  = [author["name"] for author in project["authors"]]
        floor    = self.major_minor(project["requires-python"])
        notice   = self.tree.read("LICENSE.md")
        code     = project["license"].partition(" AND ")[0]
        script   = self.tree.read(".mise/tasks/gha/summarize.py")

        return [
            Parity(
                label = f"{self.readme} Python badge ↔ pyproject.toml requires-python",
                left  = self.extract(
                    message = f"{self.readme} carries no Python badge line",
                    # Captures the `<major>.<minor>` the badge displays, as in 3.14+
                    pattern = r"python\.svg.*?(\d+\.\d+)\+",
                    text    = self.landing
                ),
                right   = floor,
                subject = "Python version"
            ),
            Parity(
                label = "pyproject.toml target-version ↔ pyproject.toml "
                "requires-python",
                left    = self.tree.pyproject["tool"]["prose"]["target-version"],
                right   = floor,
                subject = "Python version"
            ),
            Parity(
                label = "gha/summarize.py requires-python ↔ pyproject.toml "
                "requires-python",
                left = self.extract(
                    message = "the summarize task declares no requires-python",
                    pattern = r'requires-python\s*=\s*"([^"]+)"',
                    text    = script
                ),
                right   = project["requires-python"],
                subject = "Python version"
            ),
            Parity(
                label   = ".mise/config.toml python ↔ pyproject.toml requires-python",
                left    = self.major_minor(self.tree.tools["python"]),
                right   = floor,
                subject = "Python version"
            ),
            Parity(
                label = f"{self.readme} Docs badge ↔ pyproject.toml Homepage",
                left  = self.extract(
                    message = f"{self.readme} carries no Docs badge line",
                    # The greedy prefix makes the capture match the line's last link
                    pattern = r"docs\.svg[^\n]*\]\((\S+?)\)",
                    text    = self.landing
                ),
                right   = homepage,
                subject = "site address"
            ),
            Parity(
                label = f"{self.readme} Coverage badge ↔ pyproject.toml Homepage",
                left  = self.extract(
                    message = f"{self.readme} carries no Coverage badge line",
                    pattern = r"badge/dynamic/json\?url=([^&]+)",
                    text    = self.landing
                ),
                right   = urljoin(homepage, "coverage.json"),
                subject = "site address"
            ),
            Parity(
                label   = "pyproject.toml Documentation ↔ pyproject.toml Homepage",
                left    = project["urls"]["Documentation"],
                right   = homepage,
                subject = "site address"
            ),
            Parity(
                label = "CITATION.cff license ↔ pyproject.toml license, its first term",
                left    = citation.license,
                right   = code,
                subject = "license"
            ),
            Parity(
                label   = "CITATION.cff version ↔ pyproject.toml version",
                left    = citation.version,
                right   = project["version"],
                subject = "version"
            ),
            Parity(
                label   = "CITATION.cff repository-code ↔ pyproject.toml Repository",
                left    = citation.repository,
                right   = project["urls"]["Repository"],
                subject = "repository address"
            ),
            Parity(
                label   = "CITATION.cff authors ↔ pyproject.toml authors",
                left    = citation.names,
                right   = authors,
                subject = "authors"
            ),
            Parity(
                label = "CITATION.cff aliases ↔ .github/CODEOWNERS owners",
                left  = citation.owners,
                right = self.extract(
                    message = ".github/CODEOWNERS assigns no owner to every path",
                    # A greedy prefix matches the last catch-all, which GitHub honors
                    pattern = r"(?m)[\s\S]*^\*(?=\s|\Z)[ \t]*([^\n#]*?)[ \t]*(?:#.*)?$",
                    text    = self.tree.read(".github/CODEOWNERS")
                ),
                subject = "author logins"
            ),
            Parity(
                label   = "LICENSE.md title ↔ pyproject.toml license, its first term",
                left    = notice.partition("\n")[0],
                right   = f"{code} License",
                subject = "license"
            ),
            Parity(
                label = "LICENSE.md copyright holders ↔ pyproject.toml authors",
                left  = self.extract(
                    message = "LICENSE.md carries no copyright line",
                    pattern = r"Copyright \(c\) \d{4} (.+)",
                    text    = notice
                ),
                right   = self.serial(authors),
                subject = "authors"
            ),
            Parity(
                label = "gha/summarize.py minijinja pin ↔ installed minijinja version",
                left  = self.extract(
                    message = "the summarize task pins no minijinja version",
                    pattern = r'minijinja==(\S+?)"',
                    text    = script
                ),
                right   = version("minijinja"),
                subject = "minijinja version"
            ),
            Parity(
                label   = "docs/package.json @vitest/coverage-v8 ↔ vitest",
                left    = self.site["@vitest/coverage-v8"],
                right   = self.site["vitest"],
                subject = "vitest version"
            ),
            Parity(
                label   = "docs/package.json @types/node ↔ .mise/config.toml node",
                left    = self.site["@types/node"].partition(".")[0],
                right   = self.tree.tools["node"].partition(".")[0],
                subject = "Node major version"
            ),
            Parity(
                label   = "pyproject.toml required-version ↔ .mise/config.toml uv",
                left    = self.tree.pyproject["tool"]["uv"]["required-version"],
                right   = f"=={self.tree.tools['uv']}",
                subject = "uv version"
            ),
            *self.actions,
            *self.badges,
            *self.faces,
            *self.runners,
            *self.widths
        ]

    @property
    def readme(self) -> str:
        """
        Names the README the manifest's `[project].readme` declares.
        """
        return self.tree.pyproject["project"]["readme"]

    @property
    def runners(self) -> list[Parity]:
        """
        Pairs the runner image each job names across every workflow with the
        first job's, leaving out a job calling a reusable workflow, which
        names no image of its own.
        """
        (first, image), *rest = [
            (f"{path} {name}", job["runs-on"])
            for path, jobs in self.tree.workflows.items()
            for name, job in jobs.items()
            if "uses" not in job
        ]
        return [
            Parity(
                label   = f"runs-on in {first} ↔ {home}",
                left    = image,
                right   = repeat,
                subject = "runner image"
            )
            for home, repeat in rest
        ]

    @property
    def site(self) -> dict[str, str]:
        """
        Reads every package `docs/package.json` pins for the site.
        """
        return self.tree.parsed("docs/package.json")["devDependencies"]

    @property
    def widths(self) -> list[Parity]:
        """
        Pairs each width the chart theme's `Chrome` record declares with
        the width `paint.ts` gives the mark it is named for, and the theme's
        plate width with the width `schemas.ts` gives a drawing's plate.
        """
        theme = Theme()
        paint = self.tree.read("docs/.vitepress/lib/shared/drawing/paint.ts")

        return [
            *(
                Parity(
                    label = f"src/tidemark/figures/theme.py Chrome {mark} ↔ paint.ts "
                    f"{mark}",
                    left  = f"{width:g}",
                    right = self.extract(
                        message = f"paint.ts gives the {mark} mark no width",
                        pattern = rf"(?m)^\s*'?{mark}'?\s*: outline\('\w+', ([\d.]+)",
                        text    = paint
                    ),
                    subject = f"{mark} width"
                )
                for mark, width in theme.chrome.marks.items()
            ),
            Parity(
                label = "src/tidemark/figures/theme.py plate width ↔ schemas.ts PLATE "
                "width",
                left  = f"{theme.plate[0]:g}",
                right = self.extract(
                    message = "schemas.ts declares no PLATE width",
                    pattern = r"(?s)PLATE: Plate = \{.*?\n  width\s*: (\d+)",
                    text    = self.tree.read(
                        "docs/.vitepress/lib/shared/drawing/schemas.ts"
                    )
                ),
                subject = "plate width"
            )
        ]

    @staticmethod
    def exact(pin: requirements.Requirement) -> bool:
        """
        Tells whether `pin` names one version rather than a range.
        """
        return [
            (spec.operator, "*" in spec.version) for spec in pin.specifier
        ] == [("==", False)]

    @staticmethod
    def extract(message: str, pattern: str, text: str) -> str:
        """
        Reads the first group `pattern` captures in `text`, or returns
        `message` where nothing matches, so a pattern that finds nothing
        reports a mismatch carrying that message rather than two empty
        strings that compare equal.
        """
        return match[1] if (match := search(pattern, text)) else message

    @staticmethod
    def major_minor(value: str) -> str:
        """
        Reads the first `<major>.<minor>` version number in `value`.
        """
        return ParityCheck.extract(
            f"cannot parse major.minor from {value!r}",
            r"(\d+\.\d+)",
            value
        )

    def ranges(self) -> Iterator[Finding]:
        """
        Names each version specifier that gives a range where the repository
        needs one version:

        - A package `docs/package.json` pins loosely, which the lockfile
          check would pass
        - The hatchling build requirement
        - Each build constraint beneath it

        Hatchling and its own dependencies are resolved outside `uv.lock`,
        so only an exact pin here holds them to one version.
        """
        if loose := [
            name for name, pin in self.site.items() if not fullmatch(
                r"\d+\.\d+\.\d+(?:-[\w.]+)?",
                pin
            )
        ]:
            yield Finding(
                message = "docs/package.json pins no exact version for "
                f"{self.serial(loose)}"
            )
        if not any(
            pin.name == "hatchling" and self.exact(pin)
            for pin in map(
                requirements.Requirement,
                self.tree.pyproject["build-system"]["requires"]
            )
        ):
            yield Finding(message="no build-system requirement pins hatchling exactly")
        if floating := [
            pin.name
            for pin in map(
                requirements.Requirement,
                self.tree.pyproject["tool"]["uv"]["build-constraint-dependencies"]
            )
            if not self.exact(pin)
        ]:
            yield Finding(
                message = "pyproject.toml constrains no exact version of "
                f"{self.serial(floating)}"
            )

    def scan(self) -> Iterator[Finding]:
        """
        Names each pair whose two sides differ, after each specifier
        `ranges` finds too loose.
        """
        yield from self.ranges()
        for pair in self.pairs:
            yield from pair.findings
