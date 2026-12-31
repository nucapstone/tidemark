"""
Holds the checks on what the repository pins, meaning `ParityCheck`, which
holds each pin and each shared declaration equal to the same value in every
other file that names it, and `LockCheck`, which holds each tool mise pins
to a full entry in `.mise/mise.lock` without reaching the network.
"""

from collections        import defaultdict
from collections.abc    import Iterator
from functools          import cached_property
from importlib.metadata import version
from packaging          import requirements
from pathlib            import Path
from re                 import findall, search
from typing             import ClassVar
from urllib.parse       import urljoin, urlsplit

from tidemark.site.citations.licenses  import Licensing
from tidemark.site.citations.schemas   import Bibliography
from tidemark.site.docs.captions       import Caption
from tidemark.site.docs.inventory      import RENDERED
from tidemark.site.identity.schemas    import DIGITS, Palette
from tidemark.site.identity.values     import Faces
from tidemark.sources.storage.releases import Pack, Release
from tidemark.tooling.repo.checks      import Check
from tidemark.tooling.repo.schemas     import Citation, Finding, Parity


class LockCheck(Check):
    """
    Every tool `.mise/config.toml` pins has an entry in `.mise/mise.lock`
    at that version, holding an address and a checksum for each platform the
    lockfile covers unless the tool's own `os` list excludes it.

    `lock:check` runs `mise lock --check`, which passes a platform entry
    with no address wherever mise can look the address up and verify the
    download against the checksum, so this check is the only one to fail on
    that entry. `lock:check` also fails on each version a dry run of `mise
    lock` would prune and on each tool it fails to resolve.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Reads each pinned tool's entry at its pinned version, naming one
        that is missing and every platform the entry leaves without a `url`
        or a `checksum`.
        """
        tools     = self.tree.parsed(".mise/config.toml")["tools"]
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

        for tool, pin in sorted(self.tree.tools.items()):
            entry = next(
                (lock for lock in locks.get(tool, []) if lock["version"] == pin),
                None
            )
            if entry is None:
                yield Finding(message=f".mise/mise.lock locks no {tool} at {pin}")
                continue

            declared = tools[tool]
            systems  = declared.get("os") if isinstance(declared, dict) else None
            for platform in platforms:
                block            = entry.get(f"platforms.{platform}", {})
                system, arch, *_ = platform.split("-")
                if (
                    not block
                    and systems
                    and system             not in systems
                    and f"{system}/{arch}" not in systems
                ):
                    continue
                if absent := sorted({"checksum", "url"} - block.keys()):
                    yield Finding(
                        message = f".mise/mise.lock locks no {self.serial(absent)} "
                        f"for {tool} on {platform}"
                    )


class ParityCheck(Check):
    """
    Every cross-config pin and shared declaration agrees across its homes,
    the citation file and `LICENSE.md` included, and the hatchling build
    requirement and each build constraint name one version.

    The owners `.github/CODEOWNERS` assigns every path to are compared
    with the GitHub login the citation keeps as each author's alias, in the
    citation's order.

    The manifest's license expression and `license-files` are compared
    with what `licenses.toml` declares for the files the wheel ships, the
    citation file's license with the declaration's first license, each
    license a citation reference names with the declaration, and the title
    of `LICENSE.md` with that license's name. Each pattern the manifest's
    `license-files` names is compared with the files it matches in the
    checkout.

    Each file the wheel and the site ship and each release asset is compared
    with the entries the declaration lists, each package `bundled.json`
    records the site's build carrying with the license and the copyright
    lines the declaration lists for it, each family's copyright line with
    the license text beside the face, each asset the declaration names with
    the assets a release carries, each package it lists with the record,
    each file a holder names with the files the checkout ships under its
    license, each data product in `references.bib` with a source, and each
    source with an entry.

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

    The runner image each job names is compared with the first job's across
    every workflow, and each third-party action's pin with the pin its first
    workflow step names.
    """

    record: ClassVar[Path] = RENDERED / "bundled.json"
    """
    What the site's build records of each package its bundle carries.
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
    def bundled(self) -> list[Parity]:
        """
        Pairs the license and the copyright lines of each package the site's
        bundle carries with those the declaration lists for the package, or
        for the family `Faces` names for it.
        """
        families = self.declared.families
        declared = self.declared.packaged | {
            face.package: families[face.family]
            for _, face in Faces()
            if face.family in families
        }

        return [
            Parity(
                label   = f"{self.record} {package} ↔ {Licensing.file}",
                left    = [held["license"], *held["copyrights"]],
                right   = declared.get(package, "no license"),
                subject = "bundled package license"
            )
            for package, held in self.carried.items()
        ]

    @property
    def carried(self) -> dict[str, dict]:
        """
        Reads what the site's build records of each package its bundle
        carries.
        """
        return self.tree.parsed(self.record)

    @property
    def copyrights(self) -> list[Parity]:
        """
        Pairs the copyright lines each font license's texts open on, and the
        Reserved Font Names those lines declare, with its declared families.
        """
        fonts = {
            key: (entry, entry.opening(Path()))
            for key, entry in self.declared.licenses.items()
            if entry.families
        }

        return [
            parity
            for key, (entry, lines) in fonts.items()
            for parity in (
                Parity(
                    label   = f"{Licensing.file} {key} copyright lines ↔ its texts",
                    left    = sorted(each.copyright for each in entry.families),
                    right   = lines,
                    subject = "font copyright"
                ),
                Parity(
                    label = f"{Licensing.file} {key} Reserved Font Names ↔ its texts",
                    left  = sorted(
                        each.reserved for each in entry.families if each.reserved
                    ),
                    right = sorted(
                        findall(r'Reserved Font Name "([^"]+)"', "\n".join(lines))
                    ),
                    subject = "Reserved Font Name"
                )
            )
        ]

    @cached_property
    def declared(self) -> Licensing:
        """
        Reads `licenses.toml` from the checkout in the working directory.
        """
        return Licensing.read(Path())

    @property
    def faces(self) -> list[Parity]:
        """
        Pairs the Fontsource package each face the `Faces` record declares
        with the one `docs/package.json` pins under the same name, which the
        site loads the face from.
        """
        pinned = self.site

        return [
            Parity(
                label = f"src/tidemark/site/identity/values.py Faces {kind} package ↔ "
                "docs/package.json",
                left    = face.package,
                right   = face.package if face.package in pinned else "no such package",
                subject = f"{kind} face package"
            )
            for kind, face in Faces()
        ]

    @property
    def landing(self) -> str:
        """
        Reads the README the manifest names, which every badge sits in.
        """
        return self.tree.read(self.readme)

    @property
    def licenses(self) -> list[Parity]:
        """
        Pairs each pattern the manifest's `license-files` names with the
        same pattern where it matches a file in the checkout, the wheel
        shipping each file it matches as a license text.
        """
        return [
            Parity(
                label   = f"pyproject.toml license-files {pattern} ↔ the checkout",
                left    = pattern,
                right   = pattern if any(Path().glob(pattern)) else "no such file",
                subject = "license file"
            )
            for pattern in self.tree.pyproject["project"]["license-files"]
        ]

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
        terms    = self.declared
        wheel    = [path for path in self.shipped if path.startswith("src/tidemark/")]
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
                label   = f"pyproject.toml license ↔ {Licensing.file}",
                left    = project["license"],
                right   = terms.expression(wheel),
                subject = "license"
            ),
            Parity(
                label   = f"pyproject.toml license-files ↔ {Licensing.file}",
                left    = str(project["license-files"]),
                right   = str(terms.texts(wheel)),
                subject = "license file"
            ),
            Parity(
                label   = f"CITATION.cff license ↔ {Licensing.file}, its first license",
                left    = citation.license,
                right   = terms.code,
                subject = "license"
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
                right   = terms.licenses[terms.code].name,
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
            *self.bundled,
            *self.copyrights,
            *self.faces,
            *self.licenses,
            *self.references,
            *self.runners
        ]

    @property
    def readme(self) -> str:
        """
        Names the README the manifest's `[project].readme` declares.
        """
        return self.tree.pyproject["project"]["readme"]

    @property
    def references(self) -> list[Parity]:
        """
        Pairs the license each reference in `CITATION.cff` names with the
        same license where the declaration lists it.
        """
        return [
            Parity(
                label = f"CITATION.cff {reference.title} license ↔ {Licensing.file}",
                left  = reference.license,
                right = (
                    reference.license
                    if reference.license in self.declared.licenses
                    else "no such license"
                ),
                subject = "license"
            )
            for reference in Citation.read(self.tree).references
        ]

    @property
    def runners(self) -> list[Parity]:
        """
        Pairs the runner image each job names across every workflow with the
        first job's, leaving out a job calling a reusable workflow, which
        names no image of its own.
        """
        (first, image), *rest = [
            (f"{path} {name}", job.runs_on)
            for path, jobs in self.tree.jobs.items()
            for name, job in jobs.items()
            if job.runs_on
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

    @cached_property
    def shipped(self) -> list[str]:
        """
        Lists each file below the folders the wheel and the site ship from,
        as the declaration reads a path.
        """
        return [
            path.as_posix()
            for root in ("src/tidemark", *self.declared.bundled)
            for path in sorted(Path(root).rglob("*"))
            if path.is_file() and "__pycache__" not in path.parts
        ]

    @property
    def site(self) -> dict[str, str]:
        """
        Reads every package `docs/package.json` pins for the site, the
        versions its `catalog` holds included.
        """
        manifest = self.tree.parsed("docs/package.json")

        return manifest["devDependencies"] | manifest["catalog"]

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

    def images(self) -> Iterator[Finding]:
        """
        Checks the README's Markdown images and HTML sources against the raw
        addresses of files under `docs/assets/` on `main`. GitHub Packages
        needs absolute addresses, and shields.io serves the badge values.
        """
        repository = urlsplit(self.tree.pyproject["project"]["urls"]["Repository"])
        base       = f"https://raw.githubusercontent.com{repository.path}/main/"
        assets     = {
            base + file for file in self.shipped if file.startswith("docs/assets/")
        }
        sources = [
            *findall(r"!\[[^\]]*\]\(([^)]*)\)", self.landing),
            *findall(r"""\bsrc(?:set)?\s*=\s*["']([^"']*)["']""", self.landing)
        ]
        yield from self.listed(
            {
                source for source in sources
                if not source.startswith("https://img.shields.io/")
            } - assets,
            "README images without a raw address for a file under docs/assets/",
            file = Path(self.readme)
        )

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
        Names the hatchling build requirement, or a build constraint beneath
        it, wherever it gives a range rather than one version.

        Hatchling and its own dependencies are resolved outside `uv.lock`,
        so only an exact pin here holds them to one version.
        """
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
        Names each broken image address, loose specifier, and pair whose two
        sides differ, before what `undeclared` names.
        """
        yield from self.images()
        yield from self.ranges()
        for pair in self.pairs:
            yield from pair.findings

        yield from self.undeclared()

    def undeclared(self) -> Iterator[Finding]:
        """
        Names each file and release asset the declaration leaves under no
        entry, each asset it names that no release carries, each package
        it lists that the site's bundle does not carry, each file a holder
        names that the checkout does not ship under the holder's license,
        each drawing the files of a source it cites leave out, each data
        product no source declares, and each source no entry cites.
        """
        assets = [
            *(each.asset for each in Pack),
            Release.site, Release.notice, Release.media
        ]
        cited   = Bibliography.read(Bibliography.file)
        shipped = self.shipped
        terms   = self.declared

        for found, message in (
            (
                terms.lacking(assets=assets, files=shipped),
                "files and release assets falling under no license or source"
            ),
            (
                {
                    asset
                    for entry in [*terms.licenses.values(), *terms.sources.values()]
                    for asset in entry.assets
                } - {*assets},
                "release assets no release carries"
            ),
            (terms.packages - self.carried.keys(), "packages no bundle carries"),
            (
                {
                    file
                    for entry in terms.licenses.values()
                    for holder in entry.holders
                    for file in holder.files
                    if file not in shipped or not entry.covers(file)
                },
                "holder files missing or outside their license's files"
            ),
            (
                {
                    f"{caption.file} under {key}"
                    for caption in Caption.committed()
                    for key in caption.cited
                    if key in terms.sources and not terms.sources[key].covers(
                        caption.file
                    )
                },
                "drawings the files of a source they cite leave out"
            ),
            (
                cited.datasets.keys() - terms.sources.keys(),
                "data products no source declares"
            ),
            (terms.sources.keys() - cited.entries.keys(), "sources no entry cites")
        ):
            yield from self.listed(found, message, file=Licensing.file)
