"""
Declares `Frontmatter`, the metadata an issue spec opens on,
validated against the fields `spec-writing.md` sets out and the labels
`.github/labels.toml` registers.
"""

from pydantic import AfterValidator, BaseModel, PositiveInt, Strict, StringConstraints
from typing   import Annotated

from tidemark.tooling.repo.schemas import Registry

type LabelName = Annotated[str, AfterValidator(Registry.admits)]
type Number    = Annotated[PositiveInt, Strict()]
type Slug      = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]


class Frontmatter(BaseModel, extra="forbid", frozen=True):
    """
    The fields an issue spec opens on, each one GitHub keeps apart from the
    body, where `depends` holds an issue number or the kebab-case slug of a
    spec not yet filed.
    """

    depends : tuple[Number | Slug, ...] = ()
    labels  : tuple[LabelName, ...]     = ()
    title   : str | None                = None
