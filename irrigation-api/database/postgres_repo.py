"""
PostgreSQL repository implementation using SQLAlchemy.
Handles database initialization, user persistence, and irrigation zone CRUD operations.
"""

from fastapi import HTTPException
from sqlalchemy import text
from database.base import BaseUserRepository, BaseZoneRepository
from database.connection import SessionLocal, User
from datetime import datetime
import time
from database.zone_schema import (
    DEFAULT_LAST_WATERED,
    DEFAULT_STATUS,
    MAX_ZONES,
    MAX_ZONES_PER_USER,
    NA_DURATION,
    ZoneModel,
    format_duration,
    zone_to_dict,
)


class PostgresUserRepository(BaseUserRepository):
    """Repository handling user data operations against PostgreSQL."""

    def get_user_by_username(self, username: str):
        """Retrieves a user record by username using raw SQL text query."""
        db = SessionLocal()
        try:
            query = text("SELECT username, user_password FROM users WHERE username = :user")
            return db.execute(query, {"user": username}).fetchone()
        finally:
            db.close()

    def create_user(self, username: str, hashed_pwd: str):
        """Creates and persists a new user with a hashed password."""
        db = SessionLocal()
        try:
            db_user = User(username=username, user_password=hashed_pwd)  # type: ignore
            db.add(db_user)
            db.commit()
            db.refresh(db_user)
            return db_user
        finally:
            db.close()


class PostgresZoneRepository(BaseZoneRepository):
    """Repository handling irrigation zone management and telemetry state in PostgreSQL."""

    def get_all_zones(self) -> dict:
        """Retrieves all zones (fallback)."""
        db = SessionLocal()
        try:
            zones = db.query(ZoneModel).all()
            return {
                z.id: zone_to_dict(
                    zone_id=z.id,
                    name=z.name,
                    status=z.status,
                    last_watered=z.last_watered,
                    last_watered_duration=z.last_watered_duration,
                    include_id=False,
                )
                for z in zones
            }
        finally:
            db.close()

    def get_zones_by_user(self, owner: str) -> dict:
        """Retrieves irrigation zones strictly for a specific user."""
        db = SessionLocal()
        try:
            zones = db.query(ZoneModel).filter(ZoneModel.owner == owner).all()
            return {
                z.id: zone_to_dict(
                    zone_id=z.id,
                    name=z.name,
                    status=z.status,
                    last_watered=z.last_watered,
                    last_watered_duration=z.last_watered_duration,
                    include_id=False,
                )
                for z in zones
            }
        finally:
            db.close()

    def toggle_zone(self, zone_id: int, event_time: str, owner: str = None) -> dict:  # type: ignore
        """Toggles a zone and automatically calculates running duration based on timestamps."""
        db = SessionLocal()
        try:
            query = db.query(ZoneModel).filter(ZoneModel.id == zone_id)
            if owner:
                query = query.filter(ZoneModel.owner == owner)
            zone = query.first()

            if not zone:
                return None  # type: ignore

            current_time = time.time()

            if zone.status == DEFAULT_STATUS:
                zone.status = "on"
                zone.started_at = current_time
            else:
                zone.status = DEFAULT_STATUS
                zone.last_watered = event_time
                if zone.started_at:
                    elapsed_seconds = int(current_time - zone.started_at)
                    zone.last_watered_duration = format_duration(elapsed_seconds)
                else:
                    zone.last_watered_duration = NA_DURATION
                zone.started_at = None

            db.commit()
            db.refresh(zone)
            return zone_to_dict(
                zone_id=zone.id,
                name=zone.name,
                status=zone.status,
                last_watered=zone.last_watered,
                last_watered_duration=zone.last_watered_duration,
                include_id=False,
            )
        finally:
            db.close()

    def add_zone(self, name: str, owner: str = "default_user") -> dict:
        """Adds a new irrigation zone linked to the active user."""
        db = SessionLocal()
        try:
            user_zones_count = db.query(ZoneModel).filter(ZoneModel.owner == owner).count()
            if user_zones_count >= MAX_ZONES_PER_USER:
                raise HTTPException(
                    status_code=400,
                    detail=f"Maximum limit of {MAX_ZONES_PER_USER} zones reached for this account.",
                )
            existing_zone = db.query(ZoneModel).filter(ZoneModel.name == name, ZoneModel.owner == owner).first()
            if existing_zone:
                raise HTTPException(status_code=400, detail="A zone with this name already exists!")

            new_zone = ZoneModel(
                name=name,
                owner=owner,
                status=DEFAULT_STATUS,
                last_watered=DEFAULT_LAST_WATERED,
            )  # type: ignore
            db.add(new_zone)
            db.commit()
            excess_zones = (
                db.query(ZoneModel).order_by(ZoneModel.created_at.desc(), ZoneModel.id.desc()).offset(MAX_ZONES).all()
            )
            for z in excess_zones:
                db.delete(z)
            if excess_zones:
                db.commit()
            db.refresh(new_zone)
            return zone_to_dict(
                zone_id=new_zone.id,
                name=new_zone.name,
                status=new_zone.status,
                last_watered=new_zone.last_watered,
                last_watered_duration=new_zone.last_watered_duration,
                include_id=True,
            )
        finally:
            db.close()

    def delete_zone(self, zone_id: int, owner: str = None) -> bool:  # type: ignore
        """Deletes an irrigation zone by its ID and owner."""
        db = SessionLocal()
        try:
            query = db.query(ZoneModel).filter(ZoneModel.id == zone_id)
            if owner:
                query = query.filter(ZoneModel.owner == owner)
            zone = query.first()

            if not zone:
                return False
            db.delete(zone)
            db.commit()
            return True
        finally:
            db.close()

    def rename_zone(self, zone_id: int, new_name: str, owner: str | None = None) -> dict | None:
        """Renames an irrigation zone by ID while enforcing owner isolation and unique names."""
        db = SessionLocal()
        try:
            query = db.query(ZoneModel).filter(ZoneModel.id == zone_id)
            if owner:
                query = query.filter(ZoneModel.owner == owner)
            zone = query.first()

            if not zone:
                return None

            zone_owner = owner or zone.owner
            duplicate = (
                db.query(ZoneModel)
                .filter(
                    ZoneModel.owner == zone_owner,
                    ZoneModel.name == new_name,
                    ZoneModel.id != zone_id,
                )
                .first()
            )
            if duplicate:
                raise HTTPException(
                    status_code=400, detail="A zone with this name already exists!"
                )

            zone.name = new_name
            db.commit()
            db.refresh(zone)
            return zone_to_dict(
                zone_id=zone.id,
                name=zone.name,
                status=zone.status,
                last_watered=zone.last_watered,
                last_watered_duration=zone.last_watered_duration,
                include_id=True,
            )
        finally:
            db.close()

    MAX_WATERING_SECONDS = 60 * 60
    def shutoff_stale_zones(self, max_seconds: int = MAX_WATERING_SECONDS) -> list[dict]:
        """Stops zones that have been active longer than max_seconds and returns stopped zones."""
        db = SessionLocal()
        try:
            current_time = time.time()
            event_time = datetime.now().strftime("%Y-%m-%d-%H:%M")
            active_zones = (
                db.query(ZoneModel)
                .filter(ZoneModel.status == "on", ZoneModel.started_at.isnot(None))
                .all()
            )

            stopped = []
            for zone in active_zones:
                elapsed_seconds = int(current_time - zone.started_at)
                if elapsed_seconds > max_seconds:
                    zone.status = DEFAULT_STATUS
                    zone.last_watered = event_time
                    zone.last_watered_duration = format_duration(elapsed_seconds)
                    zone.started_at = None
                    stopped.append(
                        zone_to_dict(
                            zone_id=zone.id,
                            name=zone.name,
                            status=zone.status,
                            last_watered=zone.last_watered,
                            last_watered_duration=zone.last_watered_duration,
                            include_id=True,
                        )
                    )

            if stopped:
                db.commit()
            return stopped
        finally:
            db.close()