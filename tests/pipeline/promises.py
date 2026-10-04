"""
Pins the sentences the methods page's card states for a table, meaning one
phrase for each kind of check a schema carries, read from the schema itself,
and a refusal wherever a check, a flag, or a column takes no phrase, which
fails this suite for any table step whose schema carries one.
"""

from enum               import StrEnum
from hamilton.htypes    import Parallelizable
from pandera.api.checks import Check
from pandera.polars     import DataFrameModel, Field, PolarsData, dataframe_check
from pandera.typing.polars import DataFrame as Checked
from polars                import DataFrame, LazyFrame, col
from pytest                import mark, param, raises

from tidemark.pipeline.graph    import Graph
from tidemark.pipeline.promises import Promises, Unphrased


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
    three : str | None = Field(nullable=True)
    two   : str | None = Field(coerce=True, nullable=True)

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
    Asserts that one of pandera's own checks laid on the table as a whole is
    refused, since its phrase would name no column.
    """
    with raises(Unphrased):
        Promises.described(Check.ge(0))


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


def test_a_schema_letting_through_an_undeclared_column_is_refused():
    """
    Asserts a schema that is not strict is refused, since no sentence could
    say which columns its table carries.
    """
    loose = type("Loose", (DataFrameModel,), {"__annotations__": {"level": float}})

    with raises(Unphrased):
        Promises.of(loose)


def test_a_table_filling_and_casting_promises_only_what_its_check_holds():
    """
    Asserts a schema filling a column the frame lacks promises only that no
    other column is there, and one casting a column holds it to its declared
    type once cast.
    """
    assert Promises.of(Mostly).sentences[-1] == (
        "It carries no column beyond its 3, each of its declared type or one that "
        "casts to it"
    )


@mark.parametrize(
    "model, said",
    [
        param(Pair, "No two rows share the same `site` and `side`", id="two-columns"),
        param(Filled, None, id="no-key")
    ]
)
def test_a_key_reads_as_the_columns_no_two_rows_share(
    model : type[DataFrameModel],
    said  : str | None
):
    """
    Asserts a key over several columns names them all, and a table with no
    key states no key at all.

    Args:
        model : The table read.
        said  : The sentence its key reads as, or nothing where it has none.
    """
    keyed = [one for one in Promises.of(model).sentences if one.startswith(
        "No two rows"
    )]

    assert keyed == ([said] if said else [])


@mark.parametrize(
    "model, said",
    [
        param(Filled, "No column is ever empty", id="none-empty"),
        param(Mostly, "`one` are never empty", id="more-empty-than-filled")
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


@mark.parametrize(
    "field",
    [
        param({"gt": 0}, id="gt"),
        param({"le": 1}, id="le"),
        param({"lt": 1}, id="lt"),
        param({"str_matches": r"^[a-z]+$"}, id="a-pattern-other-than-digits"),
        param(
            {"in_range": {"include_min": False, "max_value": 1, "min_value": 0}},
            id = "an-exclusive-bound"
        ),
        param({"unique": True}, id="a-unique-column")
    ]
)
def test_a_check_no_phrase_states_is_refused(field: dict[str, object]):
    """
    Asserts that a column carrying a check no phrase states, a bound the
    phrase does not cover, or a flag no sentence names is refused rather
    than left out, which is what fails the render and this suite where a
    table step gains one.

    Args:
        field: What the posed column declares.
    """
    with raises(Unphrased):
        Promises.of(unchecked(**field))


def test_every_table_the_package_declares_states_its_promises():
    """
    Asserts that every step returning a table carries a sentence for each
    promise its schema keeps, and that an object, which no schema checks,
    carries none, so no table step reaches the card unstated.
    """
    steps = Graph.over().shape

    assert all((step.promises is None) == (step.kind == "object") for step in steps)
    assert all(step.promises.sentences for step in steps if step.promises)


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
    promised = Promises.promised(annotation)

    assert (promised.model if promised else None) == model


@mark.parametrize(
    "value, written",
    [
        (43.0,   "43"),
        (-71.1,  "\N{MINUS SIGN}71.1"),
        (-60000, "\N{MINUS SIGN}60,000"),
        (0,      "0")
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
        (["`a`"],               "`a`"),
        (["`a`", "`b`"],        "`a` or `b`"),
        (["`a`", "`b`", "`c`"], "`a`, `b`, or `c`")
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


def unchecked(**field: object) -> type[DataFrameModel]:
    """
    Builds a strict table whose one column declares `field`.
    """
    return type(
        "Unchecked",
        (DataFrameModel,),
        {
            "Config"          : type("Config", (), {"strict": True}),
            "__annotations__" : {"level": float},
            "level"           : Field(**field)
        }
    )
