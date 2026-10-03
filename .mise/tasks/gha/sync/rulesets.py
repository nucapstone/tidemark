#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Apply the rulesets and the repository settings on GitHub?"
# MISE description = "Apply the rulesets and the repository settings they leave out"
"""
Creates or updates every ruleset `.github/rulesets/*.json` declares, as the
`gha:sync:rulesets` task, on the repository `gh` resolves, which is the one
`GH_REPO` names when it is set and the working tree's otherwise. The task
reads the rulesets as `Rulesets`, and it then sets the merge, homepage,
Actions, and Pages settings the rulesets leave to the repository itself.
It takes the homepage from the `Homepage` address `pyproject.toml` declares
under `[project.urls]`.
"""

from functools     import cached_property
from github        import GhCall
from pathlib       import Path
from pydantic      import BaseModel, RootModel
from pydantic_core import from_json
from typing        import Self

from tidemark.repo.tree import Tree


class Ruleset(RootModel[dict], frozen=True):
    """
    One ruleset `.github/rulesets/` declares, held as it is written, which
    is the body the task sends GitHub.
    """

    @property
    def name(self) -> str:
        """
        Reads the name GitHub knows the ruleset by.
        """
        return self.root["name"]


class Rulesets(BaseModel, extra="forbid", frozen=True):
    """
    The rulesets `.github/rulesets/` declares, each keyed by the file it is
    read from, beside the homepage address, which is one of the repository
    settings the rulesets leave out.
    """

    declared : dict[Path, Ruleset]
    homepage : str

    @cached_property
    def live(self) -> dict[str, int]:
        """
        Reads the id of every ruleset the repository carries, keyed by the
        ruleset's name.
        """
        return {
            ruleset["name"]: ruleset["id"]
            for ruleset in GhCall.api("rulesets", "-X", "GET").read()
        }

    def api(self, method: str, path: str, body: dict | None = None) -> str:
        """
        Sends `method` to `path` under the repository `gh` resolves, sending
        `body` as JSON on stdin when given, and returns its stdout.
        """
        return GhCall.api(path, "-X", method, body=body).output()

    def apply(self):
        """
        Updates each ruleset in place where the repository already carries a
        ruleset of the same name, and creates it otherwise.
        """
        for path, ruleset in self.declared.items():
            if (existing := self.live.get(ruleset.name)) is not None:
                self.api("PUT", f"rulesets/{existing}", ruleset.root)
                print(f"updated {ruleset.name!r} from {path}")
            else:
                self.api("POST", "rulesets", ruleset.root)
                print(f"created {ruleset.name!r} from {path}")

    def configure(self):
        """
        Sets the merge, homepage, Actions, and Pages settings the rulesets
        leave to the repository itself, updating the Pages site where the
        repository has one and creating it where it has none.
        """
        GhCall.of(
            "repo",
            "edit",
            "--delete-branch-on-merge",
            "--enable-merge-commit=false",
            "--enable-rebase-merge=false",
            "--enable-squash-merge",
            f"--homepage={self.homepage}"
        ).output()
        self.api(
            body = {
                "allow_update_branch"         : True,
                "squash_merge_commit_message" : "PR_BODY",
                "squash_merge_commit_title"   : "PR_TITLE"
            },
            method = "PATCH",
            path   = ""
        )
        self.api(
            body = {
                "allowed_actions"      : "all",
                "enabled"              : True,
                "sha_pinning_required" : True
            },
            method = "PUT",
            path   = "actions/permissions"
        )
        self.api(
            body = {
                "can_approve_pull_request_reviews" : False,
                "default_workflow_permissions"     : "read"
            },
            method = "PUT",
            path   = "actions/permissions/workflow"
        )
        self.api(
            body   = {"build_type": "workflow"},
            method = "PUT" if GhCall.api("pages").attempt().returncode == 0 else "POST",
            path   = "pages"
        )
        print("merge, homepage, Actions, and Pages settings applied")

    @classmethod
    def read(cls) -> Self:
        """
        Reads every ruleset `.github/rulesets/*.json` declares, in path
        order, and the `Homepage` address `pyproject.toml` declares.
        """
        return cls(
            declared = {
                path: from_json(path.read_text(encoding="utf-8"))
                for path in sorted(Path(".github/rulesets").glob("*.json"))
            },
            homepage = Tree().homepage
        )


if __name__ == "__main__":

    rulesets = Rulesets.read()
    rulesets.apply()
    rulesets.configure()
