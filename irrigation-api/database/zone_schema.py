"""
Shared schema definitions, constants, and formatting helpers for irrigation zones.
Used by both PostgreSQL and DynamoDB repositories to avoid duplicated domain logic.
"""

MAX_ZONES = 30
MAX_ZONES_PER_USER = 20

DEFAULT_STATUS = "off"
DEFAULT_LAST_WATERED = "Never"
DEFAULT_DURATION = "00:00"
NA_DURATION = "N/A"

try:
    from sqlalchemy import Column, DateTime, Float, Integer, String, func

    from database.connection import Base

    class ZoneModel(Base):
        """SQLAlchemy model representing an irrigation zone in PostgreSQL."""

        __tablename__ = "zones"

        id = Column(Integer, primary_key=True, index=True)
        name = Column(String, nullable=False)
        owner = Column(String, nullable=False)
        status = Column(String, default=DEFAULT_STATUS)
        last_watered = Column(String, default=DEFAULT_LAST_WATERED)
        last_watered_duration = Column(String, default=DEFAULT_DURATION)
        started_at = Column(Float, nullable=True)
        created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
except ImportError:
    ZoneModel = None  # type: ignore[assignment,misc]


def format_duration(elapsed_seconds: int | float | None) -> str:
    """Formats elapsed watering time in seconds into a human-readable string."""
    if elapsed_seconds is None:
        return NA_DURATION

    total = max(0, int(elapsed_seconds))
    days = total // 86400
    hours = (total % 86400) // 3600
    minutes = (total % 3600) // 60
    seconds = total % 60

    if days > 0:
        return f"{days}d {hours}h {minutes}m"
    if hours > 0:
        return f"{hours}h {minutes}m"
    if minutes > 0:
        return f"{minutes}m {seconds}s"
    return f"{seconds}s"


def zone_to_dict(
    zone_id: int | str,
    name: str | None,
    status: str | None = DEFAULT_STATUS,
    last_watered: str | None = DEFAULT_LAST_WATERED,
    last_watered_duration: str | None = DEFAULT_DURATION,
    include_id: bool = True,
) -> dict:
    """Builds the standard zone dictionary expected by callers and the frontend."""
    data = {
        "name": name,
        "status": status or DEFAULT_STATUS,
        "last_watered": last_watered or DEFAULT_LAST_WATERED,
        "last_watered_duration": last_watered_duration or DEFAULT_DURATION,
    }
    if include_id:
        return {"id": int(zone_id), **data}
    return data
