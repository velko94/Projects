import pytest
from _pytest.monkeypatch import MonkeyPatch

from database.base import BaseZoneRepository
from database.connection import Base, engine
from database.factory import init_db


class _DummyZoneRepository(BaseZoneRepository):
    def get_zones_by_user(self, owner: str) -> dict:
        return {}

    def get_all_zones(self) -> dict:
        return {}

    def toggle_zone(self, zone_id: int, event_time: str, owner: str = None) -> dict:  # type: ignore
        return {}

    def add_zone(self, name: str, owner: str = "default_user") -> dict:
        return {}

    def delete_zone(self, zone_id: int, owner: str = None) -> bool:  # type: ignore
        return False

    def rename_zone(self, zone_id: int, new_name: str, owner: str | None = None) -> dict | None:
        return None

    def get_active_zones(self) -> list[dict]:
        return []

    def mark_zone_stopped(
        self,
        zone_id: int,
        event_time: str,
        duration: str,
        owner: str | None = None,
    ) -> dict | None:
        return None


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """Sets up test database tables and avoids instantiating unimplemented repo methods."""
    Base.metadata.create_all(bind=engine)
    mp = MonkeyPatch()
    try:
        mp.setattr("database.factory.get_zone_repository", lambda: _DummyZoneRepository())
        init_db()
    finally:
        mp.undo()
