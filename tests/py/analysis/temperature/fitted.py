"""
Pins the ledger the air temperature fit adds to the one `tidemark compare`
closes on.
"""

from common.series import utc
from datetime      import timedelta
from numpy         import arange, cos, pi
from polars        import DataFrame, lit

from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.temperature.fits   import Warming
from tidemark.analysis.temperature.fitted import Temperature


def test_the_ledger_counts_each_gauge_and_the_paired_readings_once():
    """
    Asserts that the ledger `tidemark compare` closes on names each table's
    file, its rows, what one row is, and a count read from it, one gauge in
    the singular and the paired readings counted once across both rows of
    the sizes.
    """
    hours = 5 * 24
    built = Warming(
        air_station = "NWLON_8411060",
        paired      = DataFrame(
            {
                "air_celsius"   : 10 + 5 * cos(2 * pi * (arange(hours) % 24) / 24),
                "difference"    : 0.001 * cos(2 * pi * arange(hours) / 12.42),
                "navd88_meters" : [0.0] * hours,
                "sensor_navd88" : 5.0,
                "time"          : [
                    utc(2025, 6, 1) + timedelta(hours=hour) for hour in range(hours)
                ]
            }
        ),
        reference = "Hohonu_tide_Machias_radar",
        screened  = 0,
        station   = "Hohonu_tide_Machias_ultrasonic"
    )
    config = PipelineConfig(resamples=20)
    tables = Temperature(
        correction  = built.correction(config),
        sensitivity = built.sensitivity(config).with_columns(
            reference_distance_m = lit(0.0),
            sensor               = lit("ultrasonic")
        ),
        sizes = built.sizes([utc(2025, 6, 2, 12)])
    )

    assert [(item.label, item.count, item.rest) for item in tables.ledger.items] == [
        ("correction.parquet", 1, ("gauge and reference", "1 gauge")),
        ("sensitivity.parquet", 6, ("term, gauge, and reference", "1 gauge")),
        ("sizes.parquet", 2, ("gauge, reference, and instants", "120 readings"))
    ]
