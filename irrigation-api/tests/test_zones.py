"""
Unit tests for irrigation zone management logic:
1. Retrieving all available irrigation zones.
2. Toggling zone operational state ('on'/'off') and updating timestamps.
3. Adding new irrigation zones and preventing duplicate names.
4. Deleting irrigation zones by ID.
"""

import pytest
from fastapi import HTTPException

from database.base import BaseZoneRepository


class InMemoryZoneRepository(BaseZoneRepository):
    """In-memory mock repository for testing zone operations without a real database."""

    def __init__(self):
        self.storage = {
            1: {"name": "Greenhouse Zone", "owner": "default_user", "status": "off", "last_watered": "Never"},
            2: {
                "name": "Lawn Sprinklers",
                "owner": "default_user",
                "status": "on",
                "last_watered": "2026-06-01 10:00:00",
            },
        }
        self.next_id = 3

    def get_zones_by_user(self, owner: str) -> dict:
        """Retrieves irrigation zones for a specific user."""
        return {z_id: data for z_id, data in self.storage.items() if data.get("owner") == owner}

    def get_all_zones(self) -> dict:
        """Retrieves all zones from in-memory storage."""
        return self.storage

    def toggle_zone(self, zone_id: int, event_time: str, owner: str = None) -> dict:  # type: ignore
        """Toggles zone status and updates last watered time if turned 'on'."""
        if zone_id not in self.storage:
            return None  # type: ignore

        zone = self.storage[zone_id]
        if owner and zone.get("owner") != owner:
            return None  # type: ignore

        if zone["status"] == "off":
            zone["status"] = "on"
            zone["last_watered"] = event_time
        else:
            zone["status"] = "off"

        return zone

    def add_zone(self, name: str, owner: str = "default_user") -> dict:
        """Adds a new zone if the name is unique."""
        for z in self.storage.values():
            if z["name"] == name and z.get("owner") == owner:
                raise HTTPException(status_code=400, detail="A zone with this name already exists!")

        new_id = self.next_id
        self.next_id += 1

        new_zone = {"id": new_id, "name": name, "owner": owner, "status": "off", "last_watered": "Never"}
        self.storage[new_id] = new_zone
        return new_zone

    def delete_zone(self, zone_id: int, owner: str = None) -> bool:  # type: ignore
        """Deletes a zone by ID if it exists."""
        if zone_id in self.storage:
            if owner and self.storage[zone_id].get("owner") != owner:
                return False
            del self.storage[zone_id]
            return True
        return False

    def rename_zone(self, zone_id: int, new_name: str, owner: str | None = None) -> dict | None:
        """Renames a zone if it exists and belongs to the owner."""
        zone = self.storage.get(zone_id)
        if not zone:
            return None
        if owner is not None and zone.get("owner") != owner:
            return None
        for z_id, existing in self.storage.items():
            if z_id != zone_id and existing.get("owner") == zone.get("owner") and existing.get("name") == new_name:
                raise HTTPException(status_code=400, detail="A zone with this name already exists!")
        zone["name"] = new_name
        return {"id": zone_id, **zone}

    def get_active_zones(self) -> list[dict]:
        """Returns currently active ('on') zones from in-memory storage."""
        return [
            {
                "id": zone_id,
                "name": data.get("name"),
                "owner": data.get("owner"),
                "started_at": data.get("started_at"),
            }
            for zone_id, data in self.storage.items()
            if data.get("status") == "on"
        ]

    def mark_zone_stopped(
        self,
        zone_id: int,
        event_time: str,
        duration: str,
        owner: str | None = None,
    ) -> dict | None:
        """Marks a zone as off in memory and updates last watering metadata."""
        zone = self.storage.get(zone_id)
        if not zone:
            return None
        if owner is not None and zone.get("owner") != owner:
            return None

        zone["status"] = "off"
        zone["last_watered"] = event_time
        zone["last_watered_duration"] = duration
        zone.pop("started_at", None)
        return {"id": zone_id, **zone}


@pytest.fixture(autouse=True)
def override_zone_repository(monkeypatch):
    """Fixture to inject the in-memory zone mock repository."""
    mock_zone_repo = InMemoryZoneRepository()
    monkeypatch.setattr("database.factory.get_zone_repository", lambda: mock_zone_repo)
    monkeypatch.setattr("routers.zones.get_zone_repository", lambda: mock_zone_repo)
    return mock_zone_repo


def test_get_all_zones():
    """Test 1: Successfully retrieves all pre-configured zones."""
    repo = InMemoryZoneRepository()
    zones = repo.get_all_zones()

    assert len(zones) == 2
    assert zones[1]["name"] == "Greenhouse Zone"
    assert zones[2]["status"] == "on"


def test_toggle_zone_state():
    """Test 2: Toggling a zone flips its status and updates the timestamp when activated."""
    repo = InMemoryZoneRepository()
    timestamp = "2026-06-06 12:00:00"

    updated = repo.toggle_zone(1, timestamp)
    assert updated["status"] == "on"
    assert updated["last_watered"] == timestamp

    updated_again = repo.toggle_zone(1, timestamp)
    assert updated_again["status"] == "off"


def test_add_zone_success_and_duplicate():
    """Test 3: Adding a new zone succeeds, while adding a duplicate name raises HTTP 400."""
    repo = InMemoryZoneRepository()

    new_zone = repo.add_zone("Orchard Section")
    assert new_zone["name"] == "Orchard Section"
    assert new_zone["status"] == "off"

    with pytest.raises(HTTPException) as exc_info:
        repo.add_zone("Greenhouse Zone")

    assert exc_info.value.status_code == 400
    assert "already exists" in exc_info.value.detail


def test_delete_zone():
    """Test 4: Deleting a zone removes it from storage successfully."""
    repo = InMemoryZoneRepository()

    success = repo.delete_zone(2)
    assert success is True

    zones = repo.get_all_zones()
    assert 2 not in zones

    assert repo.delete_zone(999) is False


def test_idor_delete_and_toggle_via_router(monkeypatch):
    """BUG-001: Other authenticated users must not toggle or delete another user's zone."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import routers.zones as zones_router

    mock_repo = InMemoryZoneRepository()
    mock_repo.storage[10] = {
        "name": "Private Zone",
        "owner": "alice",
        "status": "off",
        "last_watered": "Never",
    }

    monkeypatch.setattr(zones_router, "get_zone_repository", lambda: mock_repo)
    monkeypatch.setattr(zones_router.database.factory, "get_zone_repository", lambda: mock_repo)

    app = FastAPI()
    app.include_router(zones_router.router)

    current_user = {"value": "bob"}
    app.dependency_overrides[zones_router.verify_jwt_token] = lambda: current_user["value"]

    client = TestClient(app)

    toggle_resp = client.post("/api/v1/zones/10/toggle")
    assert toggle_resp.status_code == 404
    assert mock_repo.storage[10]["status"] == "off"

    delete_resp = client.delete("/api/v1/zones/10")
    assert delete_resp.status_code == 404
    assert 10 in mock_repo.storage

def test_owner_can_toggle_and_delete_own_zone(monkeypatch):
    """Positive check: owner can toggle and delete their own zone via router."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import routers.zones as zones_router

    mock_repo = InMemoryZoneRepository()
    mock_repo.storage[10] = {
        "name": "Alice Zone",
        "owner": "alice",
        "status": "off",
        "last_watered": "Never",
    }

    monkeypatch.setattr(zones_router, "get_zone_repository", lambda: mock_repo)
    monkeypatch.setattr(zones_router.database.factory, "get_zone_repository", lambda: mock_repo)

    app = FastAPI()
    app.include_router(zones_router.router)
    app.dependency_overrides[zones_router.verify_jwt_token] = lambda: "alice"

    client = TestClient(app)

    toggle_resp = client.post("/api/v1/zones/10/toggle")
    assert toggle_resp.status_code == 200
    assert mock_repo.storage[10]["status"] == "on"

    delete_resp = client.delete("/api/v1/zones/10")
    assert delete_resp.status_code == 200
    assert 10 not in mock_repo.storage