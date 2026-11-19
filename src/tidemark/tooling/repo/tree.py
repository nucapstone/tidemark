"""
Holds `Tree`, which reads the checkout in the working directory for the
repository audit, opening each file and parsing each document once however
many checks read it. Every path it reads is relative to the working
directory, so the audit runs from the root of a clone. `Tree` reads a
shebang through `hooks.shell`, which sits under `.claude/` rather than in
the package, so this module imports only inside a checkout.
"""

from functools     import cached_property
from os            import X_OK, access
from pathlib       import Path
from pydantic      import BaseModel, PrivateAttr
from pydantic_core import from_json
from re            import search, sub
from tomllib       import loads
from urllib.parse  import urlsplit
from yaml          import safe_load

from hooks.shell import Interpreter, argv, captures, stripped
from tidemark.tooling.repo.schemas import Job, Task


class Tree(BaseModel, extra="forbid", frozen=True):
    """
    The checkout the audit reads, holding each file it opens and each
    document it parses, so a file two checks read is read once.
    """

    _documents : dict[Path, dict] = PrivateAttr(default_factory=dict)
    _texts     : dict[Path, str]  = PrivateAttr(default_factory=dict)

    @property
    def domain(self) -> str:
        """
        Reads the domain the `Homepage` address names, meaning the address
        without its scheme or its path, which the repository carries as its
        homepage and its Pages site takes as its domain.
        """
        return urlsplit(self.homepage).netloc

    @property
    def homepage(self) -> str:
        """
        Reads the `Homepage` address `[project.urls]` in `pyproject.toml`
        declares.
        """
        return self.pyproject["project"]["urls"]["Homepage"]

    @cached_property
    def jobs(self) -> dict[Path, dict[str, Job]]:
        """
        Reads every job of every workflow through `Job`, each under the name
        its workflow gives it and the path of the file declaring it.
        """
        return {
            path: {name: Job.model_validate(job) for name, job in jobs.items()}
            for path, jobs in self.workflows.items()
        }

    @property
    def keywords(self) -> list[str]:
        """
        Reads the keywords `[project]` in `pyproject.toml` declares, which
        are the repository's topics.
        """
        return self.pyproject["project"]["keywords"]

    @cached_property
    def manifests(self) -> list[Path]:
        """
        Finds every composite action manifest under `.github/actions/`,
        under either spelling of the suffix, since the runner accepts both.
        """
        return sorted(
            path
            for path in Path(".github/actions").rglob("action.*")
            if path.suffix in {".yaml", ".yml"}
        )

    @cached_property
    def pyproject(self) -> dict:
        """
        Parses `pyproject.toml`, the manifest declaring the project, its
        build requirements, and its build constraints.
        """
        return self.parsed("pyproject.toml")

    @cached_property
    def scripts(self) -> list[Path]:
        """
        Finds every script in the directory the `_.path` of the `[env]`
        block in `.mise/config.toml` puts on the path, meaning each file
        there a shell can run, which leaves out a `.DS_Store` or an editor's
        swap file beside them.
        """
        folder = Path(self.parsed(".mise/config.toml")["env"]["_"]["path"])
        return sorted(
            path for path in folder.iterdir() if path.is_file() and access(path, X_OK)
        )

    @cached_property
    def sources(self) -> list[Path]:
        """
        Finds every Python file under the folders holding the project's
        source, its hooks and drafts, its tasks, and its tests.
        """
        return sorted(
            path
            for folder in (".claude", ".mise/tasks", "src", "tests")
            for path in Path(folder).rglob("*.py")
        )

    @cached_property
    def standalone(self) -> dict[Path, dict]:
        """
        Reads the inline metadata of every task script that declares its own
        dependencies, which uv locks into a lockfile beside the script. Only
        the files of the tasks mise lists are read, which leaves out the
        compiled files under `__pycache__`, the lockfiles, and the helper
        modules beside the scripts. The `script` block is found and stripped
        of its comment marks the way the reference reader in the Python
        Packaging Authority's Inline Script Metadata specification does it.

        Returns:
            The metadata each such script declares, under its path.
        """
        return {
            path: loads(sub(r"(?m)^# ?", "", block["content"]))
            for path in sorted(self.task_files)
            if (
                block := search(
                    r"(?m)^# /// script$\s(?P<content>(^#(| .*)$\s)+)^# ///$",
                    self.read(path)
                )
            )
        }

    @cached_property
    def task_files(self) -> list[Path]:
        """
        Lists the file of every file task in the order of the task names,
        each relative to the working directory, leaving out the tasks
        `.mise/config.toml` declares inline.
        """
        return [task.declared for task in self.tasks.values() if task.file]

    @cached_property
    def tasks(self) -> dict[str, Task]:
        """
        Indexes every task the checkout declares by its own name, hidden
        ones included and global ones left out.
        """
        return {task.name: task for task in Task.listed()}

    @cached_property
    def tools(self) -> dict[str, str]:
        """
        Reads the version `.mise/config.toml` pins for each tool, under the
        name its `[tools]` table gives it.
        """
        return self.parsed(".mise/config.toml")["tools"]

    @cached_property
    def workflow_steps(self) -> list[tuple[Path, dict]]:
        """
        Gathers every workflow step of every workflow job and every
        composite action, each beside the path of the file declaring it.
        """
        return [
            (path, step)
            for path, jobs in self.workflows.items()
            for job in jobs.values()
            for step in job.get("steps", [])
        ] + [
            (path, step)
            for path in self.manifests
            for step in self.parsed(path)["runs"]["steps"]
        ]

    @cached_property
    def workflows(self) -> dict[Path, dict]:
        """
        Reads the `jobs` mapping of every workflow, reading a file with
        either the `.yml` or the `.yaml` suffix, since GitHub runs both.

        Returns:
            Those mappings, under the path of the file each was read from.
        """
        return {
            path: self.parsed(path)["jobs"]
            for path in sorted(Path(".github/workflows").iterdir())
            if path.suffix in {".yaml", ".yml"}
        }

    @staticmethod
    def invoked(line: str) -> list[tuple[str, ...]]:
        """
        Reads the argument vector of every command `line` runs.

        A shebang is a comment to the shell, so the words it hands its
        interpreter are read as a command of their own, with `stripped`
        reading an `env -S` there as it does anywhere else.
        """
        return [stripped(argv(node)) for node in captures(
            line.strip().removeprefix("#!")
        )["command"]]

    def parsed(self, path: str | Path) -> dict:
        """
        Parses the document at `path` on the first call for it, as TOML for
        a `.toml` or a `.lock` file, as JSON for a `.json` one, and as YAML
        otherwise. A later call returns the same parse.
        """
        path = Path(path)
        if path not in self._documents:
            self._documents[path] = {
                ".json" : from_json,
                ".lock" : loads,
                ".toml" : loads
            }.get(path.suffix, safe_load)(self.read(path))
        return self._documents[path]

    def read(self, path: str | Path) -> str:
        """
        Reads the file at `path` on the first call for it and returns the
        same text on every later call.
        """
        path = Path(path)
        if path not in self._texts:
            self._texts[path] = path.read_text(encoding="utf-8")
        return self._texts[path]

    def shell(self, path: str | Path) -> bool:
        """
        Reads whether a shell runs the file at `path`, meaning the program
        its shebang runs is a POSIX shell `Interpreter` declares. Python
        reads a Python task's body rather than a shell, so a command its
        docstring mentions is not a command it runs.
        """
        shebang = self.read(path).partition("\n")[0]
        return any(
            interpreter.shell
            for head, *_ in filter(None, self.invoked(shebang))
            if (interpreter := Interpreter.from_head(head))
        )

    def triggers(self, path: Path) -> dict:
        """
        Reads the events the workflow at `path` runs on, which PyYAML files
        under the boolean `True`, since YAML 1.1 reads the bare key `on`
        as one.
        """
        return self.parsed(path)[True]
