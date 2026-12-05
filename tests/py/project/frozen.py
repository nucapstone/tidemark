"""
Pins that every frozen record the package declares holds each mapping field
in the built-in `frozendict`, so nothing mutates a mapping a record hands
out.
"""

from collections.abc import Mapping
from common.classes  import descendants
from common.hooks    import ROOT
from importlib       import import_module
from pydantic        import BaseModel
from typing          import get_origin


def test_every_frozen_record_holds_its_mappings_in_a_frozendict():
    """
    Asserts that no frozen model any module of the package declares
    annotates a field as a `dict` or a `Mapping`, once every module is
    imported so each model is declared.
    """
    source = ROOT / "src"
    loaded = [
        import_module(
            ".".join(path.relative_to(source).with_suffix("").parts).removesuffix(
                ".__init__"
            )
        )
        for path in sorted(source.rglob("*.py"))
    ]

    assert loaded
    assert [
        f"{model.__module__}.{model.__qualname__}.{name}"
        for model in descendants(BaseModel)
        if model.__module__.startswith("tidemark.") and model.model_config.get("frozen")
        for name, field in model.model_fields.items()
        if {field.annotation, get_origin(field.annotation)} & {Mapping, dict}
    ] == []
