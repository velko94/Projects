"""
Zones router handling irrigation zone management (CRUD), manual toggling,
sensor telemetry ingestion, and security enforcement (JWT tokens & API Keys).
"""

import re
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, field_validator

import database.factory
import utils
from backend.config import API_KEY, API_KEY_NAME
from backend.security import verify_jwt_token
from database.factory import get_zone_repository
from routers.auth import limiter
from watchdog import run_watchdog

router = APIRouter(prefix="/api/v1", tags=["Zones"])

api_key_header = APIKeyHeader(name=API_KEY_NAME, auto_error=False)
ZONE_NAME_PATTERN = re.compile(r"^[\w -]+$", re.UNICODE)


def verify_api_key(header_key: str = Depends(api_key_header)):
    """Validates the incoming API key header for IoT sensor telemetry requests."""
    if header_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key.")
    return header_key


class SensorData(BaseModel):
    """Pydantic model for incoming IoT sensor telemetry data."""

    temperature: float
    humidity: float


class ZoneNamePayload(BaseModel):
    """Base model enforcing allowed characters and length for zone names."""

    name: str

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Zone name cannot be empty.")
        if len(cleaned) > 60:
            raise ValueError("Zone name must be at most 60 characters.")
        if not ZONE_NAME_PATTERN.match(cleaned):
            raise ValueError("Zone name can only contain letters, numbers, spaces, '-' and '_'.")
        return cleaned


class ZoneCreate(ZoneNamePayload):
    """Pydantic model for creating a new irrigation zone."""


class ZoneRename(ZoneNamePayload):
    """Pydantic model for renaming an existing irrigation zone."""


@router.get("/zones")
@limiter.limit("30/minute")
def check_zones(request: Request, current_user: str = Depends(verify_jwt_token)):
    utils.dummy_request_use(request)
    repo = get_zone_repository()
    return repo.get_zones_by_user(current_user)


@router.post("/zones")
@limiter.limit("5/minute")
def create_zone(request: Request, zone_data: ZoneCreate, current_user: str = Depends(verify_jwt_token)):
    """Creates a new irrigation zone linked to the active user."""
    utils.dummy_request_use(request)
    repo = get_zone_repository()
    return repo.add_zone(zone_data.name, owner=current_user)


@router.delete("/zones/{zone_id}")
@limiter.limit("5/minute")
def delete_zone(
    request: Request,
    zone_id: int,
    current_user: str = Depends(verify_jwt_token),
):
    """Deletes an irrigation zone owned by the authenticated user."""
    utils.dummy_request_use(request)
    repo = get_zone_repository()
    success = repo.delete_zone(zone_id, owner=current_user)
    if not success:
        raise HTTPException(status_code=404, detail="Zone not found.")
    return {"message": f"Zone {zone_id} deleted successfully."}


@router.post("/zones/{zone_id}/toggle")
@limiter.limit("5/minute")
async def toggle(
    request: Request,
    zone_id: int,
    current_user: str = Depends(verify_jwt_token),
):
    """
    Toggles an irrigation zone state (on/off) and updates the last watered timestamp.
    Protected by rate limiting (max 5 requests/minute) and JWT authentication.
    """
    utils.dummy_request_use(request)
    event_time = datetime.now().strftime("%Y-%m-%d-%H:%M")
    repo = database.factory.get_zone_repository()
    zone = repo.toggle_zone(zone_id, event_time, owner=current_user)
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found.")
    return {"message": f"Zone {zone_id} toggled successfully.", "zone": zone}


@router.post("/telemetry/", dependencies=[Depends(verify_api_key)])
@limiter.limit("5/minute")
def receive_telemetry(request: Request, data: SensorData):
    """
    Endpoint for IoT hardware sensors to push environmental telemetry data.
    Secured via a pre-shared API Key header. Evaluates soil moisture levels.
    """
    utils.dummy_request_use(request)
    if data.humidity < 30:
        return {"status": "success", "msg": "Soil is dry, consider watering!", "telemetry": data}
    else:
        return {"status": "success", "msg": "Data received successfully.", "telemetry": data}


@router.patch("/zones/{zone_id}")
@limiter.limit("5/minute")
def rename_zone(
    request: Request,
    zone_id: int,
    zone_data: ZoneRename,
    current_user: str = Depends(verify_jwt_token),
):
    """Renames an existing irrigation zone owned by the authenticated user."""
    utils.dummy_request_use(request)
    repo = get_zone_repository()
    updated = repo.rename_zone(zone_id, zone_data.name, owner=current_user)
    if not updated:
        raise HTTPException(status_code=404, detail="Zone not found.")
    return {"message": f"Zone {zone_id} renamed successfully.", "zone": updated}


@router.post("/zones/watchdog", dependencies=[Depends(verify_api_key)])
@limiter.limit("10/minute")
def trigger_watchdog(request: Request):
    """Runs the >60 min active watering watchdog, shuts off stale zones, and sends alerts."""
    utils.dummy_request_use(request)
    return run_watchdog()
