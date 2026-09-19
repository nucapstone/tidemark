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
    manifests  No composite action manifest carries a YAML anchor, which
               the runner rejects before any step runs.
    summaries  No job other than a gate, and no step inside a composite
               action, writes to the step summary, so a run's summary page
               shows the gate's verdict and nothing else.
    syncs      Every `uv run` a task invokes, whether the task is a file
               under `.mise/tasks/` or declared inline in
               `.mise/config.toml`, opens its arguments on `--exact
               --locked`, or on `--exact --script` for a script declaring
               its own dependencies, so no run keeps a package its lockfile
               or its script no longer declares. `hooks:hook` is exempt.
    tasks      Every task passes `mise tasks validate`, so no alias is shared
               and no dependency names a task that does not exist.

Findings surface as `::error::` annotations naming the divergence or file.
"""

from collections        import defaultdict
from collections.abc    import Iterator, Sequence
from importlib.metadata import version
from json               import loads as from_json
from more_itertools     import always_iterable, duplicates_everseen
from packaging          import requirements
from pathlib            import Path
from re                 import MULTILINE, findall, finditer, fullmatch, search
from subprocess         import run
from tomllib            import loads as from_toml
from urllib.parse       import urljoin
from yaml               import AnchorToken, safe_dump, safe_load, scan


def action_pins() -> list[tuple[str, str, str]]:
    """
    Returns one parity pair per repeat of a third-party action pin,
    comparing every later home's commit against the first home's.
    """
    homes = defaultdict(list)
    for path in sorted(Path(".github").rglob("*.yml")):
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


def parity() -> Iterator[str]:
    """
    Yields an annotation for every cross-config pin or shared declaration
    that has drifted from its pair, and a hatchling build requirement that
    is not an exact pin.

    The title of `LICENSE.md` is compared with the manifest's license
    followed by `License`, which is SPDX's full name for the MIT license the
    manifest declares.

    Each badge address is compared with the `Homepage` the manifest
    declares, the Coverage badge's against that address joined with
    `coverage.json`, the file the `🌊 Pages` workflow writes into `docs/`
    for the site build to copy into the deployment. The `Documentation`
    address is compared with `Homepage` as well, and so is the `site_url`
    the site's own configuration declares, all three naming one address.
    """
    manifest = from_toml(read("pyproject.toml"))
    project  = manifest["project"]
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
        (
            "mkdocs.yml site_url ↔ pyproject.toml Homepage",
            safe_load(read("mkdocs.yml"))["site_url"],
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
        *action_pins()
    ]

    if not any(
        pin.name == "hatchling" and [spec.operator for spec in pin.specifier] == ["=="]
        for pin in map(requirements.Requirement, manifest["build-system"]["requires"])
    ):
        yield annotation("no build-system requirement pins hatchling exactly")
    for label, left, right in pairs:
        if left != right:
            yield annotation(f"parity mismatch in {label}: {left!r} vs {right!r}")


def read(path: str | Path) -> str:
    """
    Returns the text of the file at `path`.
    """
    return Path(path).read_text(encoding="utf-8")


def report(findings: list[tuple]) -> Iterator[str]:
    """
    Yields an annotation for each finding whose values are not empty, giving
    the finding's message followed by those values.
    """
    for found, message in findings:
        if found:
            yield annotation(f"{message}: {sorted(found)}")


def serial(names: Sequence[str]) -> str:
    """
    Returns `names` joined the way English writes a list, two of them
    separated by `and` and three or more by commas with `and` before the
    last, which is the form the copyright line of `LICENSE.md` takes.
    """
    if len(names) < 3:
        return " and ".join(names)

    return f"{', '.join(names[:-1])}, and {names[-1]}"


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
    Yields an annotation for every `uv run` a task invokes, in its shebang
    or its body, whose arguments do not open on `--exact --locked`, or on
    `--exact --script` for a script declaring its own dependencies. That
    covers a run missing a flag and a run placing one after the command,
    where uv passes the flag on to that command.

    A script takes `--exact` without `--locked`, because `--locked` on
    a script requires a lockfile beside it, and `--exact` alone removes
    a package the script's inline metadata no longer declares from the
    environment uv keeps for that script. The `hooks:hook` task is the one
    exemption, opening on `--no-sync` so a lockfile lagging its manifest
    never fails the hook, per `.claude/docs/ci.md`.
    """
    declared = from_toml(read(".mise/config.toml")).get("tasks", {})
    for name, spec in sorted(declared.items()):
        if name != "hooks:hook" and not fullmatch(
            r"uv run --exact --(?:locked|script).*",
            spec.get("run", "")
        ):
            yield annotation(
                file    = ".mise/config.toml",
                message = f"the {name} task runs uv without --exact --locked "
                "or --exact --script as its first arguments"
            )

    for path in filter(Path.is_file, sorted(Path(".mise/tasks").rglob("*"))):
        for number, line in enumerate(read(path).splitlines(), start=1):
            # `fullmatch` keeps the match on an invocation rather than a mention.
            if fullmatch(
                r"(?:#!/usr/bin/env -S )?uv run (?!--exact --(?:locked|script)).*",
                line
            ):
                yield annotation(
                    file    = path,
                    line    = number,
                    message = "runs uv without --exact --locked or --exact --script "
                    "as its first arguments"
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


def workflows() -> dict[Path, dict]:
    """
    Returns the `jobs` mapping of every workflow, keyed by the path of the
    file it was read from.
    """
    return {
        path: safe_load(read(path))["jobs"]
        for path in sorted(Path(".github/workflows").iterdir())
        if path.suffix in {".yaml", ".yml"}
    }


if __name__ == "__main__":

    errors = [
        error
        for check in (parity, labels, gate, manifests, summaries, syncs, tasks)
        for error in check()
    ]
    for error in errors:
        print(error)
    raise SystemExit(1 if errors else 0)
