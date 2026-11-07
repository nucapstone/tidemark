"""
Pins the sentences the methods page's card states for a table, meaning one
phrase for each kind of check a schema carries, read from the schema itself,
and a refusal wherever a check, a flag, or a column takes no phrase, which
fails this suite for any table step whose schema carries one.
"""

from common.graphs      import built
from enum               import StrEnum
from hamilton.htypes    import Parallelizable
from inspect            import signature
from pandera.api.checks import Check
from pandera.polars     import Column, DataFrameModel, Field, PolarsData, dataframe_check
from pandera.typing.polars import DataFrame as Checked
from polars                import DataFrame, LazyFrame, col
from pytest                import mark, param, raises

from tidemark.analysis.pipeline.exceptions import Unphrased
from tidemark.analysis.pipeline.promises   import PHRASES, Promises
from tidemark.analysis.pipeline.schemas    import DeclaredStep


class Cast(DataFrameModel):
    """
    A table whose check casts every column it carries to its declared type.
    """

    level: float

    class Config:
        """
        Refuses a column the table does not declare and casts each it
        carries.
        """

        coerce = True
        strict = True


class Filled(DataFrameModel):
    """
    A table no column of which is ever empty and no row of which is keyed.
    """

    level: float

    class Config:
        """
        Refuses a column the table does not declare.
        """

        strict = True


class Mostly(DataFrameModel):
    """
    A table more of whose columns may be empty than are always filled, one
    of them cast to its declared type and one filled where the frame lacks
    it.
    """

    one   : str
    three : str = Field(nullable=True)
    two   : str = Field(coerce=True, nullable=True)

    class Config:
        """
        Refuses a column the table does not declare and fills one it lacks.
        """

        add_missing_columns = True
        strict              = True


class Side(StrEnum):
    """
    The values the posed `side` column accepts, as an enumeration the way
    the package declares a closed set.
    """

    LEFT  = "left"
    RIGHT = "right"


class Sparse(DataFrameModel):
    """
    A table that may go without one of its columns, which may also be empty,
    beside one always filled.
    """

    level : float
    depth : float = Field(nullable=True, required=False)

    class Config:
        """
        Refuses a column the table does not declare.
        """

        strict = True


class Posed(DataFrameModel):
    """
    A table carrying one check of every kind the phrases state, keyed on one
    column, with one column that may be empty.
    """

    site  : str
    code  : str   = Field(nullable=True, str_matches=r"^\d+$")
    count : int   = Field(ge=0)
    level : float = Field(in_range={"max_value": 43.5, "min_value": -60000})
    side  : str   = Field(isin=list(Side))

    class Config:
        """
        Refuses a column the table does not declare, and a second row for
        one site.
        """

        strict = True
        unique = ["site"]

    @dataframe_check
    def a_site_is_named(cls, table: PolarsData) -> LazyFrame:
        """
        Checks that every row names its site.
        """
        return table.lazyframe.select(col("site").str.len_chars() > 0)


class Pair(Posed):
    """
    The posed table keyed on two of its columns.
    """

    class Config:
        """
        Refuses a second row for one site on one side.
        """

        strict = True
        unique = ["site", "side"]


def test_a_builtin_check_on_the_whole_table_is_refused():
    """
    Asserts that one of pandera's own checks laid on the table as a whole
    is refused even where its description opens on what it holds, since its
    phrase would name no column.
    """
    with raises(Unphrased):
        Promises.described(
            Check.ge(0, description="Checks that every level is 0 or more.")
        )


def test_a_check_on_the_whole_table_with_no_stated_docstring_is_refused():
    """
    Asserts a check the schema declares itself is refused where its
    docstring does not open on what the check holds.
    """

    class Mute(Filled):
        """
        A table whose own check carries a docstring opening on anything but
        what it holds.
        """

        @dataframe_check
        def a_level_is_finite(cls, table: PolarsData) -> LazyFrame:
            """
            Reads every level.
            """
            return table.lazyframe.select(col("level").is_finite())

    with raises(Unphrased):
        Promises.of(Mute)


@mark.parametrize(
    "config",
    [
        param({}, id="letting-through-an-undeclared-column"),
        param({"strict": "filter"}, id="dropping-an-undeclared-column"),
        param({"drop_invalid_rows": True, "strict": True}, id="dropping-a-failing-row")
    ]
)
def test_a_schema_its_sentences_would_misstate_is_refused(config: dict[str, object]):
    """
    Asserts a schema that is not strict, or that drops what fails it rather
    than refusing the table, is refused, since a reader of the table would
    meet a column or a row its sentences rule out.

    Args:
        config: How the posed table is configured.
    """
    with raises(Unphrased):
        Promises.of(unchecked(config))


@mark.parametrize(
    "model, said",
    [
        param(
            Filled,
            "It carries exactly its 1 column, each of its declared type",
            id = "one-column"
        ),
        param(
            Mostly,
            "It carries no column beyond its 3, each of its declared type or one that "
            "casts to it",
            id = "filling-and-casting"
        ),
        param(
            Sparse,
            "It carries no column beyond its 2, each of its declared type",
            id = "going-without-a-column"
        ),
        param(
            Cast,
            "It carries exactly its 1 column, each of its declared type or one that "
            "casts to it",
            id = "casting-every-column"
        )
    ]
)
def test_the_last_sentence_states_the_columns_the_check_holds(
    model : type[DataFrameModel],
    said  : str
):
    """
    Asserts the closing sentence counts the columns a table carries, a
    schema filling a column the frame lacks or letting the table go without
    one promises only that no other column is there, and one casting a
    column holds it to its declared type once cast.

    Args:
        model : The table read.
        said  : The sentence the card closes its list on.
    """
    assert Promises.of(model).sentences[-1] == said


@mark.parametrize(
    "model, said",
    [
        param(Pair, ["No two rows share the same `site` and `side`"], id="two-columns"),
        param(Filled, [], id="no-key")
    ]
)
def test_a_key_reads_as_the_columns_no_two_rows_share(
    model : type[DataFrameModel],
    said  : list[str]
):
    """
    Asserts a key over several columns names them all, and a table with no
    key states no key at all.

    Args:
        model : The table read.
        said  : The sentences its key reads as.
    """
    assert list(Promises.keyed(model.to_schema())) == said


@mark.parametrize(
    "model, said",
    [
        param(Filled, "No column is ever empty", id="none-empty"),
        param(Mostly, "`one` are never empty", id="more-empty-than-filled"),
        param(Sparse, "Only `depth` may be empty", id="as-many-empty-as-filled")
    ]
)
def test_the_shorter_list_of_columns_names_which_may_be_empty(
    model : type[DataFrameModel],
    said  : str
):
    """
    Asserts which columns may be empty is stated through whichever of the
    empty and the filled columns is the shorter list.

    Args:
        model : The table read.
        said  : The sentence stating which columns may be empty.
    """
    assert said in Promises.of(model).sentences


def test_every_kind_of_check_reads_as_its_own_sentence():
    """
    Asserts the posed table's promises read in order, its key first, then
    each column's check in the order the columns are declared, then the
    check the schema declares itself, which columns may be empty, and which
    columns it carries.
    """
    assert Promises.of(Posed).sentences == (
        "No two rows share a `site`", "`code`, where filled, holds digits alone",
        "`count` is 0 or more", "`level` lies between \N{MINUS SIGN}60,000 and 43.5",
        "`side` is `left` or `right`", "Every row names its site",
        "Only `code` may be empty",
        "It carries exactly its 5 columns, each of its declared type"
    )


@mark.parametrize("kind", sorted(Check.CHECK_FUNCTION_REGISTRY.keys() - PHRASES.keys()))
def test_a_check_of_a_kind_no_phrase_states_is_refused(kind: str):
    """
    Asserts a column carrying any kind of check pandera files that no phrase
    states, `greater_than`, `less_than`, and `less_than_or_equal_to` among
    them, is refused rather than left out, which is what fails the render
    and this suite where a table step's schema gains one.

    Args:
        kind: The name pandera files the check under.
    """
    column = Column(
        float,
        checks = [Check.from_builtin_check_name(kind, {}, error=kind)],
        name   = "level"
    )

    with raises(Unphrased):
        list(Promises.checked(column))


@mark.parametrize(
    "bound",
    [name for name in signature(Check.in_range).parameters if name.startswith(
        "include_"
    )]
)
def test_a_range_leaving_either_bound_open_is_refused(bound: str):
    """
    Asserts a range leaving out either of its bounds is refused, since the
    phrase states only a range holding both.

    Args:
        bound: The flag that leaves the bound out.
    """
    column = Column(
        float,
        checks = [Check.in_range(max_value=1, min_value=0, **{bound: False})],
        name   = "level"
    )

    with raises(Unphrased):
        list(Promises.checked(column))


@mark.parametrize(
    "pattern",
    [
        param(r"\d+", id="unanchored"),
        param(r"^\d+", id="open-at-the-end"),
        param(r"^\d*$", id="allowing-an-empty-value"),
        param(r"^\w+$", id="letters-as-well"),
        param("", id="no-pattern")
    ]
)
def test_a_pattern_other_than_a_run_of_digits_is_refused(pattern: str):
    """
    Asserts a column held to any pattern but a run of digits is refused,
    since the phrase states that pattern alone.

    Args:
        pattern: The pattern the column is held to.
    """
    column = Column(
        str,
        checks = [
            Check.from_builtin_check_name(
                "str_matches",
                {"pattern": pattern},
                error = "str_matches"
            )
        ],
        name = "code"
    )

    with raises(Unphrased):
        list(Promises.checked(column))


@mark.parametrize(
    "field",
    [
        param({"unique": True}, id="a-unique-column"),
        param({"alias": r"level_\d+", "regex": True}, id="a-column-named-by-pattern")
    ]
)
def test_a_column_flag_no_sentence_names_is_refused(field: dict[str, object]):
    """
    Asserts a column the schema flags as unique on its own, or names by a
    pattern, is refused, since no sentence names either flag.

    Args:
        field: What the posed column declares.
    """
    with raises(Unphrased):
        Promises.of(unchecked({"strict": True}, **field))


@mark.parametrize("kind", sorted(PHRASES))
def test_each_phrase_is_keyed_by_a_kind_pandera_files(kind: str):
    """
    Asserts each phrase is keyed by the name pandera files a built-in check
    under, so no phrase waits on a check that never arrives.

    Args:
        kind: The name the phrase is keyed by.
    """
    assert Check.is_builtin_check(kind)


@mark.parametrize("name", built().declared)
def test_every_table_the_package_declares_states_its_promises(name: str):
    """
    Asserts that each step returning a table states the promises its schema
    keeps, and that an object, which no schema checks, states none, so no
    table step reaches the card unstated. Each step is described here rather
    than at collection, so a schema no phrase states fails its own case.

    Args:
        name: One step the package ships.
    """
    step = DeclaredStep.of(built().followed(name), built().nodes[name])

    assert (step.promises is None) == (step.kind == "object")


def test_the_model_a_check_reads_is_named_beside_its_promises():
    """
    Asserts the promises name the schema they were read from, which the card
    sets in its band.
    """
    assert Promises.of(Posed).model == "Posed"


@mark.parametrize(
    "annotation, model",
    [
        param(Checked[Posed], "Posed", id="a-frame-annotated-with-its-schema"),
        param(Parallelizable[Checked[Posed]], "Posed", id="a-checked-frame-per-item"),
        param(DataFrame, None, id="a-bare-frame"),
        param(list[str], None, id="a-list")
    ]
)
def test_the_schema_is_found_through_every_wrapper_an_annotation_takes(
    annotation : object,
    model      : str | None
):
    """
    Asserts the schema a step's return annotation names is found through
    each wrapper a frame takes, and that an annotation naming no schema
    states nothing.

    Args:
        annotation : The return annotation read.
        model      : The schema found, or nothing where it names none.
    """
    assert getattr(Promises.promised(annotation), "model", None) == model


@mark.parametrize(
    "value, written",
    [
        param(43.0, "43", id="a-trailing-zero"),
        param(-71.1, "\N{MINUS SIGN}71.1", id="a-negative-fraction"),
        param(-60000, "\N{MINUS SIGN}60,000", id="a-thousands-group"),
        param(0, "0", id="zero")
    ]
)
def test_a_figure_reads_as_the_page_sets_a_number(value: float, written: str):
    """
    Asserts a figure drops its trailing zeros, groups its digits by three,
    and takes a true minus sign.

    Args:
        value   : The number a check holds.
        written : How the card writes it.
    """
    assert Promises.figure(value) == written


@mark.parametrize(
    "words, written",
    [
        param(["`a`"], "`a`", id="one"),
        param(["`a`", "`b`"], "`a` or `b`", id="two"),
        param(["`a`", "`b`", "`c`"], "`a`, `b`, or `c`", id="three")
    ]
)
def test_a_list_reads_as_english_writes_one(words: list[str], written: str):
    """
    Asserts a list of one reads as the word alone, of two as the pair
    joined, and of three or more with commas and the joining word before
    the last.

    Args:
        words   : The words joined.
        written : How the card writes them.
    """
    assert Promises.listed(words, "or") == written


def unchecked(config: dict[str, object], **field: object) -> type[DataFrameModel]:
    """
    Builds a table configured by `config` whose one column declares `field`.
    """
    return type(
        "Unchecked",
        (DataFrameModel,),
        {
            "Config"          : type("Config", (), config),
            "__annotations__" : {"level": float},
            "level"           : Field(**field)
        }
    )
