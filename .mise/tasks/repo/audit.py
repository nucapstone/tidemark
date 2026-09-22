#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "audit"
# MISE description = "Audit the pins, the registries, the gates, and the task tree"
"""
Audits repository invariants no other gate covers, exiting nonzero if any of
them fails.

    parity     Every cross-config pin and shared declaration agrees across
               its homes, the citation file and `LICENSE.md` included, and
               the hatchling build requirement is an exact pin.
    labels     Every label the release-notes categories name exists in the
               registry, every registry label sits in exactly one category,
               every hex is six lowercase hex digits no other label uses, and
               the label table in `.github/CONTRIBUTING.md` mirrors the
               registry.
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
    provisions No workflow passes the provisioning action an input its
               manifest does not declare, which GitHub only warns about, and
               the `🌊 Warm` push filter names every file a cache key is
               built from, so a change to one saves a fresh entry.
    renders    Every region of a page under `docs/` that `docs:render`
               writes still matches the declaration it is read from, so a
               column renamed in a schema reaches the page documenting it.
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
from collections.abc    import Iterable, Iterator, Sequence
from functools          import cache
from importlib.metadata import version
from itertools          import dropwhile, filterfalse
from json               import loads as from_json
from more_itertools     import always_iterable, duplicates_everseen
from packaging          import requirements
from pathlib            import Path
from re                 import MULTILINE, findall, finditer, fullmatch, search
from subprocess         import run
from tomllib            import loads as from_toml
from urllib.parse       import urljoin
from yaml               import AnchorToken, safe_dump, safe_load, scan

from hooks.options import setting
from hooks.shell   import WRAPPERS, argv, captures

LOCKED = {"--frozen-lockfile", "--lockfile-only"}

SHEBANG = "#!/usr/bin/env -S "


def action_pins() -> list[tuple[str, str, str]]:
    """
    Returns one parity pair per repeat of a third-party action pin,
    comparing every later home's commit against the first home's.
    """
    homes = defaultdict(list)
    for path in yamls(Path(".github")):
        text = read(path)
        for match in finditer(r"uses\s*:\s*(?!\./)([\w.-]+/[\w./-]+)@(\S+)", text):
            homes[match[1]].append((path, match[2]))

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


def behind(args: tuple[str, ...]) -> tuple[str, ...]:
    """
    Returns `args` with each leading wrapper and the settings it takes
    removed.
    """
    if args[:1] and args[0] in WRAPPERS:
        return behind(tuple(dropwhile(setting, args[1:])))

    return args


def exact(pin: requirements.Requirement) -> bool:
    """
    Returns whether `pin` names one version rather than a range.
    """
    return [spec.operator for spec in pin.specifier] == ["=="]


def extract(message: str, pattern: str, text: str) -> str:
    """
    Returns the first capture of `pattern` in `text`, or prints an
    annotation naming `message` and returns an empty string when nothing
    matches.
    """
    if match := search(pattern, text):
        return match[1]
    print(annotation(message))
    return ""


def gate() -> Iterator[str]:
    """
    Yields an annotation for a workflow that ends on no gate job, a gate job
    that does not wait for every other job in its workflow, and any drift
    in either direction between the status checks the main-branch ruleset
    requires and the names of the gate jobs.
    """
    required = {
        check["context"]
        for rule in from_json(read(".github/rulesets/main.json"))["rules"]
        if rule["type"] == "required_status_checks"
        for check in rule["parameters"]["required_status_checks"]
    }
    flows = workflows()
    gates = {jobs["gate"]["name"] for jobs in flows.values() if "gate" in jobs}

    for path, jobs in flows.items():
        if "gate" not in jobs:
            yield annotation("the workflow ends on no gate job", file=path)
            continue

        waits = set(always_iterable(jobs["gate"].get("needs")))
        if unwatched := jobs.keys() - waits - {"gate"}:
            yield annotation(
                message = f"the gate job does not wait for {sorted(unwatched)}",
                file    = path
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
    return [behind(argv(node)) for node in captures(
        line.strip().removeprefix(SHEBANG)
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
    jobs      = [job for flow in workflows().values() for job in flow.values()]
    installed = subsets(filterfalse(saves, jobs))
    saved     = subsets(filter(saves, jobs))

    yield from report(
        findings = [
            (installed - saved, "jobs install tool subsets no 🌊 Warm job saves"),
            (saved - installed, "🌊 Warm saves tool subsets no job installs")
        ]
    )


def labels() -> Iterator[str]:
    """
    Yields an annotation for every drift between the label registry at
    `.github/labels.toml`, the release-notes categories, and the label table
    in `.github/CONTRIBUTING.md`, covering a category label the registry
    does not declare, a registry label in no category or in more than one, a
    hex that is malformed or shared, and a table row that names or describes
    a label differently from the registry.
    """
    catalog  = ".github/labels.toml"
    guide    = ".github/CONTRIBUTING.md"
    registry = from_toml(read(catalog))["labels"]
    declared = {label["name"] for label in registry}
    named    = [
        label
        for category in safe_load(
            read(".github/release.yml")
        )["changelog"]["categories"]
        for label in category["labels"]
        if label != "*"
    ]
    categorized = set(named)
    section     = extract(
        message = f"{guide} carries no Picking Up an Issue section",
        pattern = r"(?s)Picking Up an Issue\n(.*?)\n---",
        text    = read(guide)
    )
    mirrored     = dict(findall(r"^\| `([^`]+)` \| ([^|]+?) \|$", section, MULTILINE))
    descriptions = {label["name"]: label["description"] for label in registry}
    hexes        = [label["color"] for label in registry]
    findings     = [
        (categorized - declared, "release.yml names labels the registry lacks"),
        (declared - categorized, "registry labels in no release.yml category"),
        (
            set(duplicates_everseen(named)),
            "labels in more than one release.yml category"
        ),
        (
            mirrored.items() ^ descriptions.items(),
            f"{guide} label rows that differ from {catalog}"
        ),
        (
            [color for color in hexes if not fullmatch(r"[0-9a-f]{6}", color)],
            "label colors that are not six lowercase hex digits"
        ),
        (set(duplicates_everseen(hexes)), "label colors shared by more than one label")
    ]

    yield from report(findings)


def locked() -> Iterator[str]:
    """
    Yields an annotation for every tool `.mise/config.toml` pins that
    `.mise/mise.lock` does not lock in full, meaning an entry at the
    pinned version carrying a `url` and a `checksum` for each platform the
    `lockfile_platforms` setting names.

    `mise lock --dry-run`, which `lock:check` runs, compares versions alone
    and prints an empty list for a lockfile missing a platform, so this
    check covers the block a merge dropped or a hand edit removed.
    """
    config = from_toml(read(".mise/config.toml"))
    locks  = from_toml(read(".mise/mise.lock"))["tools"]

    for tool, pin in sorted(config["tools"].items()):
        entry = next(
            (lock for lock in locks.get(tool, []) if lock["version"] == pin),
            None
        )
        if entry is None:
            yield annotation(f".mise/mise.lock locks no {tool} at {pin}")
            continue

        for platform in config["settings"]["lockfile_platforms"]:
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
    Returns every composite action manifest under `.github/actions/`.
    """
    return sorted(Path(".github/actions").glob("*/action.yml"))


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

    The title of `LICENSE.md` is compared with the manifest's license
    followed by `License`, which is SPDX's full name for the MIT license the
    manifest declares.

    The `required-version` uv reads from the manifest is compared with the
    `uv` mise pins, so a machine running any other release stops at uv's
    own error.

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
    """
    manifest = from_toml(read("pyproject.toml"))
    settings = manifest["tool"]["uv"]
    tools    = from_toml(read(".mise/config.toml"))["tools"]
    project  = manifest["project"]
    site     = from_json(read("docs/package.json"))["devDependencies"]
    readme   = project["readme"]
    landing  = read(readme)
    homepage = project["urls"]["Homepage"]
    cited    = safe_load(read("CITATION.cff"))
    notice   = read("LICENSE.md")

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
        *(
            (f"CITATION.cff {key} ↔ pyproject.toml {key}", cited[key], project[key])
            for key in ("license", "version")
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
            "LICENSE.md title ↔ pyproject.toml license",
            notice.partition("\n")[0],
            f"{project['license']} License"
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
            "gha/summarize.py jinja2 pin ↔ installed jinja2 version",
            extract(
                message = "the summarize task pins no jinja2 version",
                pattern = r'jinja2==(\S+?)"',
                text    = read(".mise/tasks/gha/summarize.py")
            ),
            version("jinja2")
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
        *action_pins()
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
    manifest = read(action)
    declared = safe_load(manifest)["inputs"].keys()

    for workflow, jobs in workflows().items():
        passed = {
            key
            for job in jobs.values()
            for step in job["steps"]
            if step.get("uses") == f"./{action.parent}"
            for key in step.get("with", {})
        }
        if unknown := sorted(passed - declared):
            yield annotation(
                file    = workflow,
                message = f"passes the provisioning action undeclared inputs: {unknown}"
            )

    warm  = Path(".github/workflows/warm.yml")
    keyed = {
        ".mise/config.toml",
        ".mise/mise.lock",
        *findall(r"hashFiles\('([^']+)'\)", manifest)
    }
    # PyYAML reads the bare key `on` as the boolean `True`, per YAML 1.1.
    if unwatched := sorted(keyed - set(safe_load(read(warm))[True]["push"]["paths"])):
        yield annotation(
            file    = warm,
            message = f"the push filter omits files a cache key hashes: {unwatched}"
        )


def read(path: str | Path) -> str:
    """
    Returns the text of the file at `path`.
    """
    return Path(path).read_text(encoding="utf-8")


def renders() -> Iterator[str]:
    """
    Yields the annotation `docs:render --check` prints for each page that
    has drifted from the declaration it is rendered from. Where the task
    fails without printing one, it yields an annotation carrying the last
    line the task wrote to standard error, which is the exception beneath a
    traceback, since a workflow command ends at its first newline. A missing
    marker or a failed import is therefore never read as drift.
    """
    rendering = run(
        ["mise", "run", "docs:render", "--check"],
        capture_output = True,
        text           = True
    )
    if rendering.returncode:
        raised = rendering.stderr.strip().splitlines()[-1:]
        yield from [
            line for line in rendering.stdout.splitlines() if line.startswith("::error")
        ] or map(
            annotation,
            raised or ["docs:render --check failed and printed nothing"]
        )


def report(findings: list[tuple]) -> Iterator[str]:
    """
    Yields an annotation for each finding whose values are not empty, giving
    the finding's message followed by those values.
    """
    for found, message in findings:
        if found:
            yield annotation(f"{message}: {sorted(found)}")


def rows() -> Iterator[str]:
    """
    Yields an annotation for every task a pull-request row runs that
    `repo:ci` does not depend on, and for every task `repo:ci` depends on
    that no row runs, reading the rows of every job that carries a matrix in
    a workflow a pull request fires, so the local sweep and a pull request
    run the same checks however the rows are split across workflows.

    The dependencies are read from the task's own `#MISE` frontmatter, which
    is TOML once the marker is removed from each line.
    """
    ran = {
        row["command"].removeprefix("mise run ")
        # PyYAML reads the bare key `on` as the boolean `True`, per YAML 1.1.
        for path, jobs in workflows().items()
        if "pull_request" in safe_load(read(path))[True]
        for job in jobs.values()
        for row in matrix(job)
    }
    swept = set(
        from_toml(
            "\n".join(
                line.removeprefix("#MISE ")
                for line in read(".mise/tasks/repo/ci").splitlines()
                if line.startswith("#MISE ")
            )
        )["depends"]
    )
    yield from report(
        findings = [
            (ran - swept, "a row runs tasks repo:ci does not depend on"),
            (swept - ran, "repo:ci depends on tasks no row runs")
        ]
    )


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
    """
    writers = [
        (path, f"the {job} job")
        for path, jobs in workflows().items()
        for job, spec in jobs.items()
        if job != "gate" and "GITHUB_STEP_SUMMARY" in safe_dump(spec)
    ] + [
        (path, "the action")
        for path in manifests_at()
        if "GITHUB_STEP_SUMMARY" in read(path)
    ]

    for path, subject in writers:
        yield annotation(
            file    = path,
            message = f"{subject} writes to the step summary, "
            "which adds a section beside the gate's verdict"
        )


def syncs() -> Iterator[str]:
    """
    Yields an annotation for every invocation `unsynced` reports, reading a
    task's shebang, its body, and the `run` an inline task declares.

    The `hooks:hook` task is the one exemption, opening its `uv run` on
    `--no-sync` so a lockfile lagging its manifest never fails the hook, per
    `.claude/docs/ci.md`.
    """
    declared = from_toml(read(".mise/config.toml")).get("tasks", {})
    for name, spec in sorted(declared.items()):
        if name != "hooks:hook":
            for message in sorted(
                set(filter(None, map(unsynced, spec.get("run", "").splitlines())))
            ):
                yield annotation(
                    file    = ".mise/config.toml",
                    message = f"the {name} task {message}"
                )

    for path in filter(Path.is_file, sorted(Path(".mise/tasks").rglob("*"))):
        for number, line in scripted(path):
            if message := unsynced(line):
                yield annotation(file=path, line=number, message=message)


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


def unsynced(line: str) -> str | None:
    """
    Returns what `line` runs outside its lockfile, or `None` where it runs
    nothing these rules cover.

    The line is read as bash rather than matched against a pattern, so an
    invocation behind a `&&`, a `||`, an `exec`, or a substitution is the
    invocation these rules see.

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
        if args[:2] == ("bun", "install") and not LOCKED.intersection(args):
            return "installs through bun without --frozen-lockfile or --lockfile-only"
        if args[:1] == ("bunx",):
            return "runs a tool through bunx rather than from node_modules/.bin"

    return None


@cache
def workflows() -> dict[Path, dict]:
    """
    Returns the `jobs` mapping of every workflow, keyed by the path of the
    file it was read from. The audit runs once and five checks read this, so
    the parse is held rather than repeated for each of them.
    """
    return {path: safe_load(read(path))["jobs"] for path in yamls(
        root = Path(".github/workflows")
    )}


def yamls(root: Path) -> list[Path]:
    """
    Returns every YAML file under `root`, under either spelling of the
    suffix, since a workflow may take one and the parity check has to read
    the same set the gate check reads.
    """
    return sorted(
        path
        for path in root.rglob("*")
        if path.is_file() and path.suffix in {".yaml", ".yml"}
    )


if __name__ == "__main__":

    errors = [
        error
        for check in (
            parity, labels, gate, kits, locked, manifests,
            provisions, renders, rows, summaries, syncs, tasks
        )
        for error in check()
    ]
    for error in errors:
        print(error)
    raise SystemExit(1 if errors else 0)
