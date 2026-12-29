from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from database.factory import get_db_type, get_zone_repository
router = APIRouter(tags=["Health"])


def _check_postgres() -> bool:
    try:
        from sqlalchemy import text
        from database.connection import engine
    except ImportError:
        return False

    if engine is None:
        return False

    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return True


def _check_dynamo() -> bool:
    repo = get_zone_repository()
    table = getattr(repo, "table", None)
    if table is None:
        return False
    table.load()
    table.scan(Limit=1)
    return True


def _check_database() -> tuple[bool, str]:
    db_type = get_db_type()
    if db_type == "postgres":
        return _check_postgres(), "postgres"
    if db_type == "dynamo":
        return _check_dynamo(), "dynamo"
    return False, db_type


@router.get("/health")
def health_check():
    db_backend = get_db_type()
    try:
        db_ok, db_backend = _check_database()
    except Exception:
        db_ok = False

    payload = {
        "status": "ok" if db_ok else "degraded",
        "db": db_backend,
        "db_healthy": db_ok,
    }
    code = status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(status_code=code, content=payload)
