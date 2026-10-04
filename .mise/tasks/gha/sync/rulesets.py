#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Apply the rulesets and the repository settings on GitHub?"
# MISE description = "Apply the rulesets and the repository settings they leave out"
"""
Creates or updates every ruleset `.github/rulesets/*.json` declares, as
the `gha:sync:rulesets` task, on the repository `gh` resolves. The task
reads the rulesets as `Rulesets` and each ruleset the repository carries
as a `ListedRuleset`, and it then sets the merge, homepage, Actions,
and Pages settings the rulesets leave to the repository itself. It takes
the homepage from the `Homepage` address `pyproject.toml` declares under
`[project.urls]`.
"""

from functools     import cached_property
from pathlib       import Path
from pydantic      import BaseModel
from pydantic_core import from_json
from task_io       import GhCall
from typing        import Self

from tidemark.repo.tree import Tree


class ListedRuleset(BaseModel, extra="ignore", frozen=True):
    """
    One ruleset the repository carries, as GitHub's listing of the
    repository's rulesets returns it.
    """

    id   : int
    name : str


class Rulesets(BaseModel, extra="forbid", frozen=True):
    """
    The rulesets `.github/rulesets/` declares, each held as its file writes
    it, which is the body the task sends GitHub, and keyed by that file,
    beside the homepage address, which is one of the repository settings the
    rulesets leave out.
    """

    declared : dict[Path, dict]
    homepage : str

    @cached_property
    def live(self) -> dict[str, int]:
        """
        Reads the id of every ruleset on every page of the repository's
        listing, keyed by the ruleset's name.
        """
        return {
            ruleset.name: ruleset.id
            for ruleset in GhCall.listing("rulesets").entries(
                ListedRuleset.model_validate
            )
        }

    def apply(self):
        """
        Updates each ruleset in place where the repository already carries a
        ruleset of the same name, and creates it otherwise.
        """
        for path, ruleset in self.declared.items():
            name = ruleset["name"]
            if (existing := self.live.get(name)) is not None:
                GhCall.api(f"rulesets/{existing}", body=ruleset, method="PUT").output()
                print(f"updated {name!r} from {path}")
            else:
                GhCall.api("rulesets", body=ruleset, method="POST").output()
                print(f"created {name!r} from {path}")

    def configure(self):
        """
        Sets the merge, homepage, Actions, and Pages settings the rulesets
        leave to the repository itself, updating the Pages site where the
        repository has one and creating it where it has none. A squash
        commit takes the pull request's title as its title and the pull
        request's body as its message.
        """
        GhCall.of(
            "repo",
            "edit",
            "--allow-update-branch",
            "--delete-branch-on-merge",
            "--enable-merge-commit=false",
            "--enable-rebase-merge=false",
            "--enable-squash-merge",
            f"--homepage={self.homepage}",
            "--squash-merge-commit-message=pr-title-description"
        ).output()
        GhCall.api(
            "actions/permissions",
            body = {
                "allowed_actions"      : "all",
                "enabled"              : True,
                "sha_pinning_required" : True
            },
            method = "PUT"
        ).output()
        GhCall.api(
            "actions/permissions/workflow",
            body = {
                "can_approve_pull_request_reviews" : False,
                "default_workflow_permissions"     : "read"
            },
            method = "PUT"
        ).output()
        GhCall.api(
            "pages",
            body   = {"build_type": "workflow"},
            method = "PUT" if GhCall.api("pages").attempt().returncode == 0 else "POST"
        ).output()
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
