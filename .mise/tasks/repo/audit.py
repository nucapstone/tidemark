#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "audit"
# MISE description = "Audit the pins, the registries, the gates, and the task tree"
"""
Audits repository invariants no other gate covers, as the `repo:audit` task
the `🦈 Audit` row runs, exiting nonzero if any of them fails.

    parity     Every cross-config pin and shared declaration agrees across
               its homes, the citation file, `LICENSE.md`, and the color of
               each README badge included, and the hatchling build
               requirement is an exact pin.
    labels     Every label the release-notes categories name exists in the
               registry, every registry label sits in exactly one category,
               the file declares nothing but its rows, a row carries a
               name, a description, and a color of six lowercase hex
               digits and no other key, no two labels share a name or a
               color, every color is one the palette holds, and every hue
               the palette keeps for a label alone is one a label wears.
    gate       Every workflow ends on a gate job that waits for every other
               job in it, and each gate job's name is the status check the
               main-branch ruleset requires.
    kits       The tool subsets the workflows install are the subsets a
               `🌊 Warm` job saves, so no job installs its tools afresh on
               every run for want of a saved archive.
    locked     Every tool `.mise/config.toml` pins has an entry in
               `.mise/mise.lock` at that version, holding an address and a
               checksum for each platform the lockfile covers.
    manifests  No composite action manifest carries a YAML anchor, which
               the runner rejects before any step runs.
    emblems    Every mark the palette declares is a file whose hexes are
               exactly the ones the palette names for it, and every
               drawing in a folder a declared mark sits in is one the
               palette declares.
    provisions No workflow passes the provisioning action an input its
               manifest does not declare, which GitHub only warns about, and
               the `🌊 Warm` push filter names every file a cache key is
               built from, so a change to one saves a fresh entry.
    renders    Every region `docs:render` writes still matches the
               declaration it is read from, so a column renamed in a schema
               reaches the page documenting it and a label added to the
               registry reaches the table `.github/CONTRIBUTING.md` carries.
    rows       The tasks the rows of every pull-request workflow run are
               the tasks `repo:ci` depends on, so the local sweep and a
               pull request run the same checks.
    summaries  No job other than a gate, and no step inside a composite
               action, writes to the step summary, so a run's summary page
               shows the gate's verdict and nothing else.
    syncs      Every `uv run` a task invokes, whether the task is a file
               under `.mise/tasks/` or declared inline in
               `.mise/config.toml`, opens its arguments on `--exact
               --locked`, which a script declaring its own dependencies
               follows with `--script`, so no run keeps a package its
               lockfile no longer declares. `hooks:hook` is exempt. Every
               `bun install` carries `--frozen-lockfile` or
               `--lockfile-only`, and no task runs `bunx`, so the site's
               tools come from `docs/bun.lock` alone.
    tasks      Every task passes `mise tasks validate`, so no alias is shared
               and no dependency names a task that does not exist.

Findings surface as `::error::` annotations naming the divergence or file.
"""

from collections        import defaultdict
from collections.abc    import Collection, Iterable, Iterator, Sequence
from functools          import cache
from importlib.metadata import version
from json               import loads as from_json
from more_itertools     import always_iterable, duplicates_everseen, partition
from packaging          import requirements
from pathlib            import Path
from pydantic           import BaseModel, BeforeValidator, Field, ValidationError
from re                 import findall, fullmatch, search
from runpy              import run_path
from subprocess         import run
from tomllib            import loads as from_toml
from typing             import Annotated
from urllib.parse       import urljoin
from yaml               import AnchorToken, safe_load, scan

from hooks.shell               import argv, captures, stripped
from tidemark.figures.theme    import Theme
from tidemark.identity.schemas import Palette

LOCKED = {"--frozen-lockfile", "--lockfile-only"}


type Hex    = Annotated[str, Field(pattern=r"^[0-9a-f]{6}$")]
type Needed = Annotated[list[str], BeforeValidator(always_iterable)]


class Job(BaseModel, extra="allow"):
    """
    One job of a workflow, holding the name GitHub displays and the ids of
    the jobs it waits for, either of which a job may leave unset.

    GitHub writes `needs` as one id or as a list of them and this model
    normalizes both to a list, which the gate check compares against the
    names the main-branch ruleset requires. Every other key a job carries
    survives the parse, because a gate job declares a runner and its steps
    besides, and only that check reads a job through this model rather than
    as the mapping `workflows` returns.
    """

    name  : str | None = None
    needs : Needed     = []


class Label(BaseModel, extra="forbid"):
    """
    One row of the label registry, carrying the name, the one-line
    description, and the six lowercase hex digits of the color that `mise
    run gha:labels` syncs to the repository.
    """

    color       : Hex
    description : str
    name        : str

    @property
    def hex(self) -> str:
        """
        Writes the label's color with the `#` a palette color opens on.
        """
        return f"#{self.color}"


class Registry(BaseModel, extra="forbid"):
    """
    The label registry as `.github/labels.toml` holds it, which is an array
    of label rows and nothing besides, so a key at the file's top level
    fails the parse.
    """

    labels: list[Label]


def action_pins() -> list[tuple[str, str, str]]:
    """
    Returns one parity pair per repeat of a third-party action pin across
    the steps of every workflow and composite action, comparing every later
    home's commit against the first home's.
    """
    homes = defaultdict(list)
    for path, step in steps():
        action, _, pin = step.get("uses", "").partition("@")
        if pin and not action.startswith("./"):
            homes[action].append((path, pin))

    return [
        (f"{action} in {first} ↔ {home}", pin, repeat)
        for action, [(first, pin), *rest] in sorted(homes.items())
        for home, repeat in rest
    ]


def annotation(message: str, **location) -> str:
    """
    Returns a GitHub Actions error annotation for `message`, locating it to
    a file and line when `location` is given.
    """
    props = ",".join(f"{key}={value}" for key, value in location.items())
    return f"::error {props}::{message}" if props else f"::error::{message}"


def drifted(regions: Iterable) -> Iterator[str]:
    """
    Yields the annotation a region of `docs:render` carries for each of
    `regions` that has drifted from the declaration it is rendered from,
    and one naming the error where a region cannot be read, such as a page
    carrying no single ordered pair of markers, so a broken page is never
    read as drift.
    """
    for region in regions:
        try:
            if region.drift:
                yield region.annotation
        except (OSError, ValueError) as error:
            yield annotation(file=region.page, message=str(error))


def emblems() -> Iterator[str]:
    """
    Yields an annotation for every mark the palette declares whose file
    is missing, or whose hexes differ from the ones the palette names for
    it, and for every drawing in a folder a declared mark sits in that the
    palette declares no mark for.

    A fill is read as every hex the file carries, in either case and from
    three to eight digits, so a copy the palette no longer holds, a mark
    taking another hex, and a hex written with an alpha channel are each
    reported, while a fill written as a color name or as `rgb()` is not
    read.
    """
    palette = Palette.shipped()

    for path, declared in palette.fills.items():
        if not Path(path).exists():
            yield annotation(
                file    = path,
                message = "the palette declares a mark no file holds"
            )
            continue

        carried = set(findall(r"#[0-9A-Fa-f]{3,8}\b", read(path)))
        if carried != declared:
            yield annotation(
                file    = path,
                message = f"the mark's fills set {serial(sorted(carried))} where the "
                f"palette names {serial(sorted(declared))}"
            )

    yield from report(
        findings = [
            (
                {
                    str(path)
                    for folder in {Path(path).parent for path in palette.emblems}
                    for path in folder.glob("*.svg")
                } - palette.emblems.keys(),
                "drawings the palette declares no mark for"
            )
        ]
    )


def exact(pin: requirements.Requirement) -> bool:
    """
    Returns whether `pin` names one version rather than a range.
    """
    return [spec.operator for spec in pin.specifier] == ["=="]


def extract(message: str, pattern: str, text: str) -> str:
    """
    Returns the first capture of `pattern` in `text`, or `message` where
    nothing matches, so the pair this feeds reports the miss by value rather
    than comparing two empty strings and finding them equal.
    """
    return match[1] if (match := search(pattern, text)) else message


def gate() -> Iterator[str]:
    """
    Yields an annotation for a workflow that ends on no gate job, a gate
    job that sets no name or does not wait for every other job in its
    workflow, and any drift in either direction between the status checks
    the main-branch ruleset requires and the names of the gate jobs.

    Reads each gate job through `Job`, which normalizes the one name GitHub
    accepts in place of a list, whereas every other check reads the mapping
    `workflows` returns.
    """
    required = {
        check["context"]
        for rule in from_json(read(".github/rulesets/main.json"))["rules"]
        if rule["type"] == "required_status_checks"
        for check in rule["parameters"]["required_status_checks"]
    }
    flows    = workflows()
    closings = {
        path: Job.model_validate(jobs["gate"])
        for path, jobs in flows.items()
        if "gate" in jobs
    }
    gates = {closing.name for closing in closings.values() if closing.name}

    # Sorted because `Path` hashing is seeded per run, so a bare set difference
    # would order the audit's findings differently between runs.
    for path in sorted(flows.keys() - closings.keys()):
        yield annotation("the workflow ends on no gate job", file=path)

    for path, closing in closings.items():
        if not closing.name:
            yield annotation(
                file    = path,
                message = "the gate job sets no name, so the status check it "
                "publishes cannot be matched against the ruleset"
            )

        if unwatched := flows[path].keys() - closing.needs - {"gate"}:
            yield annotation(
                file    = path,
                message = f"the gate job does not wait for {serial(sorted(unwatched))}"
            )

    yield from report(
        findings = [
            (
                required - gates,
                "main.json requires checks that match no gate job's name"
            ),
            (
                gates - required,
                "gate job names that main.json does not require as checks"
            )
        ]
    )


def invoked(line: str) -> list[tuple[str, ...]]:
    """
    Returns the argument vector of every command `line` runs.

    A shebang is a comment to the shell, so the words it hands its
    interpreter are read as a command of their own.
    """
    return [stripped(argv(node)) for node in captures(
        line.strip().removeprefix("#!/usr/bin/env -S ")
    )["command"]]


def kits() -> Iterator[str]:
    """
    Yields an annotation where the tool subsets the workflows install differ
    from the subsets a saving job saves, where a saving job is one that
    passes `save: 'true'` to the provisioning action, as the `🌊 Warm` jobs
    do. The mise action keys its archive by the subset it installed, so
    a subset no job saves is downloaded afresh on every run, and a saved
    subset no job installs is never read.
    """
    jobs             = [job for flow in workflows().values() for job in flow.values()]
    installed, saved = map(subsets, partition(saves, jobs))

    yield from report(
        findings = [
            (installed - saved, "jobs install tool subsets no 🌊 Warm job saves"),
            (saved - installed, "🌊 Warm saves tool subsets no job installs")
        ]
    )


@cache
def listed() -> dict[str, dict]:
    """
    Returns every task the repository declares, hidden ones included and
    global ones left out, keyed by its name, each carrying the tasks it
    depends on, the `run` an inline task declares, and the file a file task
    lives in.
    """
    listing = run(
        ["mise", "tasks", "ls", "--hidden", "--json", "--local"],
        capture_output = True,
        check          = True,
        text           = True
    )
    return {task["name"]: task for task in from_json(listing.stdout)}


def labels() -> Iterator[str]:
    """
    Yields an annotation for every drift between the label registry at
    `.github/labels.toml` and the release-notes categories.

    A finding names one of:

    - A label a release-notes category names that the registry does not
      declare
    - A registry label that sits in no category, or in more than one
    - A key at the top level of the file other than its rows
    - A key on a row beside the name, the description, and the color
    - A row that leaves out its name, its description, or its color
    - A color that is not six lowercase hex digits
    - A name or a color that two labels share

    A file or a row that fails the parse ends the check there, because every
    comparison below reads the registry that failed to build. The label
    table in `.github/CONTRIBUTING.md` is held to the registry by `renders`,
    which rewrites that table rather than comparing it.

    A color is compared with the palette as the hex `Palette.colors` holds,
    so a label keeps a palette color however the palette names it, while a
    hue the palette keeps for a label alone is named where no label wears
    it.
    """
    catalog = ".github/labels.toml"

    try:
        registry = Registry.model_validate(from_toml(read(catalog))).labels
    except ValidationError as invalid:
        for detail in invalid.errors(include_url=False):
            yield annotation(
                file    = catalog,
                message = f"{'.'.join(map(str, detail['loc']))}: {detail['msg']}"
            )
        return

    palette  = Palette.shipped()
    worn     = {label.hex for label in registry}
    declared = {label.name for label in registry}
    named    = [
        label
        for category in parsed(".github/release.yml")["changelog"]["categories"]
        for label in category["labels"]
        if label != "*"
    ]
    categorized = set(named)

    yield from report(
        findings = [
            (categorized - declared, "release.yml names labels the registry lacks"),
            (declared - categorized, "registry labels in no release.yml category"),
            (
                set(duplicates_everseen(named)),
                "labels in more than one release.yml category"
            ),
            (
                set(duplicates_everseen(label.name for label in registry)),
                "labels the registry declares more than once"
            ),
            (
                set(duplicates_everseen(label.color for label in registry)),
                "label colors shared by more than one label"
            ),
            (
                worn.difference(palette.colors.values()),
                "label colors the palette lacks"
            ),
            (
                {name for name, hue in palette.labels.items() if hue.hex not in worn},
                "hues the palette keeps for a label that no label wears"
            )
        ]
    )


def locked() -> Iterator[str]:
    """
    Yields an annotation for every tool `.mise/config.toml` pins that
    `.mise/mise.lock` does not lock in full, meaning an entry at the pinned
    version carrying a `url` and a `checksum` for each platform the lockfile
    records for any tool.

    `mise lock --dry-run`, which `lock:check` runs, compares versions alone
    and prints an empty list for a lockfile missing a platform, so this
    check covers the block a merge dropped or a hand edit removed.
    """
    locks     = from_toml(read(".mise/mise.lock"))["tools"]
    platforms = sorted(
        {
            key.removeprefix("platforms.")
            for entries in locks.values()
            for entry in entries
            for key in entry
            if key.startswith("platforms.")
        }
    )

    for tool, pin in sorted(from_toml(read(".mise/config.toml"))["tools"].items()):
        entry = next(
            (lock for lock in locks.get(tool, []) if lock["version"] == pin),
            None
        )
        if entry is None:
            yield annotation(f".mise/mise.lock locks no {tool} at {pin}")
            continue

        for platform in platforms:
            block = entry.get(f"platforms.{platform}", {})
            if absent := sorted({"checksum", "url"} - block.keys()):
                lacks = f"no {serial(absent)} for {tool} on {platform}"
                yield annotation(f".mise/mise.lock locks {lacks}")


def major_minor(value: str) -> str:
    """
    Returns the first `<major>.<minor>` version number in `value`.
    """
    return extract(f"cannot parse major.minor from {value!r}", r"(\d+\.\d+)", value)


def manifests() -> Iterator[str]:
    """
    Yields an annotation for every YAML anchor in a composite action
    manifest, which the runner's manifest parser rejects before any step
    runs.
    """
    for path in manifests_at():
        for token in scan(read(path)):
            if isinstance(token, AnchorToken):
                yield annotation(
                    file    = path,
                    line    = token.start_mark.line + 1,
                    message = "the runner rejects a YAML anchor in an action manifest, "
                    f"so remove {token.value!r}"
                )


def manifests_at() -> list[Path]:
    """
    Returns every composite action manifest under `.github/actions/`, under
    either spelling of the suffix, since the runner accepts both and the
    anchor it rejects has to be caught in each.
    """
    return sorted(
        path
        for path in Path(".github/actions").rglob("action.*")
        if path.suffix in {".yaml", ".yml"}
    )


def matrix(job: dict) -> list[dict]:
    """
    Returns the rows of a job's matrix, each naming the command that row
    runs and the tool subset it installs, and none where the job carries
    no matrix.
    """
    return (
        job.get("strategy", {})
           .get("matrix", {})
           .get("include", [])
    )


def parity() -> Iterator[str]:
    """
    Yields an annotation for every cross-config pin or shared declaration
    that has drifted from its pair, beside every finding `pinned` reports
    about the shape of a version specifier.

    The manifest's license is an expression naming the MIT license the code
    is under ahead of the SIL Open Font License the shipped faces are under,
    so the citation file's license is compared with that first term, and the
    title of `LICENSE.md` with the same term followed by `License`, which is
    SPDX's full name for the MIT license.

    The manifest's `requires-python` is compared with the Python version
    Prose targets, which Prose reads from its own table alone, with the
    summarize script's own `requires-python`, and with the major and minor
    of the `python` mise pins, which catches the interpreter moving above
    the floor, since uv's `only-system` preference already stops a run on
    one below it.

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

    Each width the chart theme's `Chrome` record declares is compared with
    the width `paint.ts` gives the mark it is named for, and the theme's
    plate width with the width `schemas.ts` gives a drawing's plate, because
    the theme writes those numbers in Python where the drawings write them
    in TypeScript.

    The runner image each job names is compared with the first job's across
    every workflow.

    The color each README badge sets its pill in, for each glyph under
    `docs/assets/badges/`, is compared with Toronto as `Palette.shipped()`
    declares it, since shields.io takes that color as a hex the README
    spells out.
    """
    manifest = from_toml(read("pyproject.toml"))
    settings = manifest["tool"]["uv"]
    tools    = from_toml(read(".mise/config.toml"))["tools"]
    project  = manifest["project"]
    site     = from_json(read("docs/package.json"))["devDependencies"]
    readme   = project["readme"]
    landing  = read(readme)
    homepage = project["urls"]["Homepage"]
    cited    = parsed("CITATION.cff")
    notice   = read("LICENSE.md")
    code     = project["license"].partition(" AND ")[0]
    script   = read(".mise/tasks/gha/summarize.py")
    toronto  = Palette.shipped().colors["toronto"].removeprefix("#")

    pairs = [
        (
            f"{readme} Python badge ↔ pyproject.toml requires-python",
            # Captures the `<major>.<minor>` the Python badge displays, as in 3.14+
            extract(
                message = f"{readme} carries no Python badge line",
                pattern = r"python\.svg.*?(\d+\.\d+)\+",
                text    = landing
            ),
            major_minor(project["requires-python"])
        ),
        (
            "pyproject.toml target-version ↔ pyproject.toml requires-python",
            manifest["tool"]["prose"]["target-version"],
            major_minor(project["requires-python"])
        ),
        (
            "gha/summarize.py requires-python ↔ pyproject.toml requires-python",
            extract(
                message = "the summarize task declares no requires-python",
                pattern = r'requires-python\s*=\s*"([^"]+)"',
                text    = script
            ),
            project["requires-python"]
        ),
        (
            ".mise/config.toml python ↔ pyproject.toml requires-python",
            major_minor(tools["python"]),
            major_minor(project["requires-python"])
        ),
        (
            f"{readme} Docs badge ↔ pyproject.toml Homepage",
            # The greedy prefix pushes the capture to the line's last link
            extract(
                message = f"{readme} carries no Docs badge line",
                pattern = r"docs\.svg[^\n]*\]\((\S+?)\)",
                text    = landing
            ),
            homepage
        ),
        (
            f"{readme} Coverage badge ↔ pyproject.toml Homepage",
            extract(
                message = f"{readme} carries no Coverage badge line",
                pattern = r"badge/dynamic/json\?url=([^&]+)",
                text    = landing
            ),
            urljoin(homepage, "coverage.json")
        ),
        (
            "pyproject.toml Documentation ↔ pyproject.toml Homepage",
            project["urls"]["Documentation"],
            homepage
        ),
        (
            "CITATION.cff license ↔ pyproject.toml license, its first term",
            cited["license"],
            code
        ),
        (
            "CITATION.cff version ↔ pyproject.toml version",
            cited["version"],
            project["version"]
        ),
        (
            "CITATION.cff repository-code ↔ pyproject.toml Repository",
            cited["repository-code"],
            project["urls"]["Repository"]
        ),
        (
            "CITATION.cff authors ↔ pyproject.toml authors",
            [
                f"{author['given-names']} {author['family-names']}"
                for author in cited["authors"]
            ],
            [author["name"] for author in project["authors"]]
        ),
        (
            "LICENSE.md title ↔ pyproject.toml license, its first term",
            notice.partition("\n")[0],
            f"{code} License"
        ),
        (
            "LICENSE.md copyright holders ↔ pyproject.toml authors",
            extract(
                message = "LICENSE.md carries no copyright line",
                pattern = r"Copyright \(c\) \d{4} (.+)",
                text    = notice
            ),
            serial([author["name"] for author in project["authors"]])
        ),
        (
            "gha/summarize.py minijinja pin ↔ installed minijinja version",
            extract(
                message = "the summarize task pins no minijinja version",
                pattern = r'minijinja==(\S+?)"',
                text    = script
            ),
            version("minijinja")
        ),
        (
            "docs/package.json @vitest/coverage-v8 ↔ vitest",
            site["@vitest/coverage-v8"],
            site["vitest"]
        ),
        (
            "docs/package.json @types/node ↔ .mise/config.toml node",
            site["@types/node"].partition(".")[0],
            tools["node"].partition(".")[0]
        ),
        (
            "pyproject.toml required-version ↔ .mise/config.toml uv",
            settings["required-version"],
            f"=={tools['uv']}"
        ),
        *(
            (
                f"{readme} {badge} badge color ↔ Palette toronto",
                extract(
                    message = f"{readme} carries no {badge} badge color",
                    pattern = rf"{badge}\.svg[^\n]*?(?:-|color=)([0-9a-f]{{6}})\b",
                    text    = landing
                ),
                toronto
            )
            for badge in sorted(
                path.stem for path in Path("docs/assets/badges").glob("*.svg")
            )
        ),
        *action_pins(),
        *runners(),
        *widths()
    ]

    yield from pinned(manifest, settings, site)
    for label, left, right in pairs:
        if left != right:
            yield annotation(f"parity mismatch in {label}: {left!r} vs {right!r}")


def pinned(manifest: dict, settings: dict, site: dict) -> Iterator[str]:
    """
    Yields an annotation for a version specifier naming a range where the
    repository needs one version, covering a package `docs/package.json`
    pins loosely, which the lockfile check would pass, the hatchling build
    requirement, and each build constraint beneath it, because hatchling's
    own dependencies are resolved outside `uv.lock`.
    """
    if loose := [
        name for name, pin in site.items() if not fullmatch(
            r"\d+\.\d+\.\d+(?:-[\w.]+)?",
            pin
        )
    ]:
        yield annotation(f"docs/package.json pins no exact version for {serial(loose)}")
    if not any(
        pin.name == "hatchling" and exact(pin)
        for pin in map(requirements.Requirement, manifest["build-system"]["requires"])
    ):
        yield annotation("no build-system requirement pins hatchling exactly")
    if floating := [
        pin.name
        for pin in map(
            requirements.Requirement,
            settings["build-constraint-dependencies"]
        )
        if not exact(pin)
    ]:
        names = serial(floating)
        yield annotation(f"pyproject.toml constrains no exact version of {names}")


def provisions() -> Iterator[str]:
    """
    Yields an annotation for every input a workflow passes the provisioning
    action that its manifest does not declare, and one where the push filter
    of the `🌊 Warm` workflow leaves out a file a cache key is built from.

    GitHub runs an action that was passed an unknown input on its defaults
    and prints a warning alone, so a renamed input otherwise goes unnoticed.
    The keyed files are the ones the manifest passes to `hashFiles` beside
    the two mise files, which the mise action hashes into its own key.
    """
    action   = Path(".github/actions/provision/action.yml")
    declared = parsed(action)["inputs"].keys()

    passed = defaultdict(set)
    for path, step in steps():
        if step.get("uses") == f"./{action.parent}":
            passed[path].update(step.get("with", {}))

    for path, keys in passed.items():
        if unknown := sorted(keys - declared):
            yield annotation(
                file    = path,
                message = f"passes the provisioning action undeclared inputs: {unknown}"
            )

    warm  = Path(".github/workflows/warm.yml")
    keyed = {
        ".mise/config.toml",
        ".mise/mise.lock",
        *findall(r"hashFiles\('([^']+)'\)", read(action))
    }
    if unwatched := sorted(keyed - set(triggers(warm)["push"]["paths"])):
        yield annotation(
            file    = warm,
            message = f"the push filter omits files a cache key hashes: {unwatched}"
        )


@cache
def parsed(path: str | Path) -> dict:
    """
    Returns the YAML document at `path`, held so a file two checks read is
    parsed once.
    """
    return safe_load(read(path))


@cache
def read(path: str | Path) -> str:
    """
    Returns the text of the file at `path`, held so a file two checks read
    is opened once.
    """
    return Path(path).read_text(encoding="utf-8")


def renders() -> Iterator[str]:
    """
    Yields what `drifted` reports for every region `docs:render` writes,
    reading the regions from the task script in this process.
    """
    return drifted(run_path(".mise/tasks/docs/render.py")["regions"]())


def report(findings: Iterable[tuple[Collection[str], str]]) -> Iterator[str]:
    """
    Yields an annotation for each finding whose values are not empty, giving
    the finding's message followed by those values.
    """
    for found, message in findings:
        if found:
            yield annotation(f"{message}: {serial(sorted(found))}")


def rows() -> Iterator[str]:
    """
    Yields an annotation for every task a pull-request row runs that
    `repo:ci` does not depend on, and for every task `repo:ci` depends on
    that no row runs, reading the rows of every job that carries a matrix in
    a workflow a pull request fires, so the local sweep and a pull request
    run the same checks however the rows are split across workflows.
    """
    ran = {
        row["command"].removeprefix("mise run ")
        for path, jobs in workflows().items()
        if "pull_request" in triggers(path)
        for job in jobs.values()
        for row in matrix(job)
    }
    swept = set(listed()["repo:ci"]["depends"])
    yield from report(
        findings = [
            (ran - swept, "a row runs tasks repo:ci does not depend on"),
            (swept - ran, "repo:ci depends on tasks no row runs")
        ]
    )


def runners() -> list[tuple[str, str, str]]:
    """
    Pairs the runner image each job names across every workflow with the
    first job's, leaving out a job calling a reusable workflow, which names
    no image of its own.
    """
    (first, image), *rest = [
        (f"{path} {name}", job["runs-on"])
        for path, jobs in workflows().items()
        for name, job in jobs.items()
        if "uses" not in job
    ]
    return [(f"runs-on in {first} ↔ {home}", image, repeat) for home, repeat in rest]


def saves(job: dict) -> bool:
    """
    Returns whether `job` passes the provisioning action `save: 'true'`, as
    the `🌊 Warm` jobs do.
    """
    return any(step.get("with", {}).get("save") == "true" for step in job["steps"])


def scripted(path: Path) -> Iterator[tuple[int, str]]:
    """
    Yields the number and the text of every line in `path` that a shell
    runs, meaning its shebang and, where that shebang hands the file to
    bash, each line of its body. A Python task's body is read by Python
    rather than by a shell, so naming an invocation in its prose is not
    making one.
    """
    lines = read(path).splitlines()
    if not lines:
        return

    yield 1, lines[0]
    if "bash" in lines[0]:
        yield from enumerate(lines[1:], start=2)


def serial(names: Sequence[str]) -> str:
    """
    Returns `names` joined the way English writes a list, two of them
    separated by `and` and three or more by commas with `and` before the
    last, which is the form the copyright line of `LICENSE.md` takes.
    """
    if len(names) < 3:
        return " and ".join(names)

    return f"{', '.join(names[:-1])}, and {names[-1]}"


def steps() -> list[tuple[Path, dict]]:
    """
    Returns every step of every workflow job and every composite action,
    each beside the path of the file declaring it.
    """
    return [
        (path, step)
        for path, jobs in workflows().items()
        for job in jobs.values()
        for step in job.get("steps", [])
    ] + [
        (path, step)
        for path in manifests_at()
        for step in parsed(path)["runs"]["steps"]
    ]


def subsets(jobs: Iterable[dict]) -> set[str]:
    """
    Returns every tool subset `jobs` pass to the provisioning action, read
    from a job's `TOOLS` variable, a matrix row's `tools`, and a step's own
    `tools` input. A value holding an expression passes one of the others
    on, so it is left out.
    """
    return {
        value
        for job in jobs
        for value in (
            job.get("env", {}).get("TOOLS"),
            *(
                row.get("tools")
                for row in matrix(job)
            ),
            *(step.get("with", {}).get("tools") for step in job["steps"])
        )
        if value and "${{" not in value
    }


def summaries() -> Iterator[str]:
    """
    Yields an annotation for every job other than a gate, and every
    composite action, that writes to the step summary. The runner adds
    whatever such a step writes to the run's summary page, beside the
    verdict the gate renders.

    A step reaches that page either by naming the variable itself or by
    running the task that reads it, so both spellings are matched.
    """
    writes  = r"GITHUB_STEP_SUMMARY|gha:summarize"
    writers = [
        (path, f"the {job} job")
        for path, jobs in workflows().items()
        for job, spec in jobs.items()
        if job != "gate" and search(writes, str(spec))
    ] + [(path, "the action") for path in manifests_at() if search(writes, read(path))]

    for path, subject in writers:
        yield annotation(
            file    = path,
            message = f"{subject} writes to the step summary, "
            "which adds a section beside the gate's verdict"
        )


def syncs() -> Iterator[str]:
    """
    Yields an annotation for every invocation `unsynced` reports across the
    tasks mise lists, reading a file task's shebang and body and the `run`
    an inline task declares.

    The `hooks:hook` task is the one exemption, opening its `uv run` on
    `--no-sync` so a lockfile lagging its manifest never fails the hook, per
    `.claude/docs/ci.md`.
    """
    for name, task in sorted(listed().items()):
        if task["file"]:
            path = Path(task["file"]).relative_to(Path.cwd())
            for number, line in scripted(path):
                if message := unsynced(line):
                    yield annotation(file=path, line=number, message=message)
        elif name != "hooks:hook":
            lines = "\n".join(task["run"]).splitlines()
            for message in sorted(set(filter(None, map(unsynced, lines)))):
                yield annotation(
                    file    = Path(task["source"]).relative_to(Path.cwd()),
                    message = f"the {name} task {message}"
                )


def tasks() -> Iterator[str]:
    """
    Yields an annotation for every error `mise tasks validate` finds across
    the task tree, such as an alias two tasks share or a dependency naming a
    task that does not exist, and prints each warning it finds.
    """
    validation = run(
        ["mise", "tasks", "validate", "--json"],
        capture_output = True,
        text           = True
    )
    if not validation.stdout:
        yield annotation(
            message = validation.stderr.strip() or "mise tasks validate wrote no report"
        )
        return

    for issue in from_json(validation.stdout)["issues"]:
        message = f"{issue['task']}: {issue['message']}"
        if details := issue.get("details"):
            message = f"{message} ({details})"
        if issue["severity"] == "error":
            yield annotation(message)
        else:
            print(f"::warning::{message}")


def triggers(path: Path) -> dict:
    """
    Returns the events the workflow at `path` runs on, which PyYAML files
    under the boolean `True`, since YAML 1.1 reads the bare key `on` as one.
    """
    return parsed(path)[True]


def unsynced(line: str) -> str | None:
    """
    Returns what `line` runs outside its lockfile, or `None` where it runs
    nothing these rules cover.

    The line is read as bash, so an invocation behind a `&&`, a `||`, an
    `exec`, a `mise x --`, or a substitution is one these rules match.

    A `uv run` opens its arguments on `--exact --locked`, which covers a run
    missing a flag and a run placing one after the command, where uv passes
    the flag on to that command. A script declaring its own dependencies
    follows the pair with `--script` and reads the lockfile `lock:sync`
    writes beside it, so `--locked` fails the run where that lockfile is
    missing or lags the script's inline metadata.

    A `bun install` carries `--frozen-lockfile` or `--lockfile-only`, where
    a bare one would resolve the manifest afresh while installing, and
    only `lock:sync` resolves, writing the lockfile alone. No line runs
    `bunx`, and a task runs a tool from `node_modules/.bin` instead. Where
    `node_modules` lacks the tool, `bunx` downloads its newest release,
    and `bunx --no-install` runs the copy an earlier download left in bun's
    temporary directory.
    """
    for args in invoked(line):
        if args[:2] == ("uv", "run") and args[2:4] != ("--exact", "--locked"):
            return "runs uv without --exact --locked as its first arguments"
        if args[:2] == ("bun", "install") and LOCKED.isdisjoint(args):
            return "installs through bun without --frozen-lockfile or --lockfile-only"
        if args[:1] == ("bunx",):
            return "runs a tool through bunx rather than from node_modules/.bin"

    return None


def widths() -> list[tuple[str, str, str]]:
    """
    Pairs each width the chart theme's `Chrome` record declares with the
    width `paint.ts` gives the mark it is named for, and the theme's plate
    width with the width `schemas.ts` gives a drawing's plate.
    """
    theme = Theme()
    paint = read("docs/.vitepress/lib/shared/paint.ts")

    return [
        *(
            (
                f"src/tidemark/figures/theme.py Chrome {mark} ↔ paint.ts {mark}",
                f"{width:g}",
                extract(
                    message = f"paint.ts gives the {mark} mark no width",
                    pattern = rf"(?m)^\s*'?{mark}'?\s*: outline\('\w+', ([\d.]+)",
                    text    = paint
                )
            )
            for mark, width in theme.chrome.marks.items()
        ),
        (
            "src/tidemark/figures/theme.py plate width ↔ schemas.ts PLATE width",
            f"{theme.plate[0]:g}",
            extract(
                message = "schemas.ts declares no PLATE width",
                pattern = r"(?s)PLATE: Plate = \{.*?\n  width\s*: (\d+)",
                text    = read("docs/.vitepress/lib/shared/schemas.ts")
            )
        )
    ]


@cache
def workflows() -> dict[Path, dict]:
    """
    Returns the `jobs` mapping of every workflow, under either spelling of
    the YAML suffix GitHub runs, keyed by the path of the file it was read
    from. The audit runs once and several checks read this, so the parse is
    held rather than repeated for each of them.
    """
    return {
        path: parsed(path)["jobs"]
        for path in sorted(Path(".github/workflows").iterdir())
        if path.suffix in {".yaml", ".yml"}
    }


if __name__ == "__main__":

    errors = [
        error
        for check in (
            parity, labels, gate, kits, locked, manifests, emblems,
            provisions, renders, rows, summaries, syncs, tasks
        )
        for error in check()
    ]
    for error in errors:
        print(error)
    raise SystemExit(1 if errors else 0)
