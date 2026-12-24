"""
Holds the fixtures the release tests share.
"""

from graphql import GraphQLSchema, build_schema
from pathlib import Path
from pytest  import fixture


@fixture
def github_schema() -> GraphQLSchema:
    """
    Builds the part of GitHub's GraphQL schema `fixtures/github.graphql`
    declares.
    """
    return build_schema(
        (Path(__file__).parent / "fixtures" / "github.graphql").read_text("utf-8")
    )
