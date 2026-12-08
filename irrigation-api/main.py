"""
Main application entry point for the Smart Irrigation API.
Handles FastAPI app initialization, middleware, rate limiting, exception handlers,
database lifespan events, and AWS Lambda integration.
"""

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum
from slowapi import Limiter, _rate_limit_exceeded_handler  # type: ignore
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from backend.config import IS_AWS_LAMBDA
from database.factory import init_db
from routers import auth, zones


@asynccontextmanager
async def lifespan(_: FastAPI):
    """
    Manages application startup and shutdown events.
    Automatically initializes the database tables on startup.
    """
    try:
        init_db()
        print("Database is initiated successfully and working ")
    except Exception as e:
        print(f"Error initializing the DB {e}")
    yield


# Initialize FastAPI application with dynamic titles and root paths based on environment
app = FastAPI(
    title="Smart Irrigation API (Cloud - AWS)" if IS_AWS_LAMBDA else "Smart Irrigation API (Local - Docker)",
    root_path="/PROD/smart-irrigation-api" if IS_AWS_LAMBDA else "",
    lifespan=lifespan,
)

# Configure CORS policies
raw_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:8180,http://127.0.0.1:8180",
)
allowed_origins_custom = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins_custom,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=3600,
)

# Initialize Rate Limiter based on client IP address
limiter = Limiter(key_func=get_remote_address, default_limits=["10/minute"])
app.state.limiter = limiter  # type: ignore
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type:ignore


"""
Custom exception handler for validation errors.
Cleans up error details by removing raw input objects and non-serializable exceptions.
"""


@app.exception_handler(RequestValidationError)
async def custom_validation_exception_handler(_request: Request, exc: RequestValidationError):
    cleaned_errors = []
    for err in exc.errors():
        err_dict = dict(err)
        err_dict.pop("input", None)  # type: ignore
        if "ctx" in err_dict and isinstance(err_dict["ctx"], dict):
            err_dict["ctx"] = {
                key: (str(val) if isinstance(val, Exception) else val)
                for key, val in err_dict["ctx"].items()
            }
        cleaned_errors.append(err_dict)

    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=jsonable_encoder({"detail": cleaned_errors}),
    )

@app.exception_handler(RateLimitExceeded)
async def custom_rate_limit_handler(_request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={
            "detail": "Too many attempts. Please try again later.",
            "retry_after": exc.detail,
        },
    )

# Register API route modules
app.include_router(auth.router)
app.include_router(zones.router)


asgi_handler = Mangum(app, api_gateway_base_path="/PROD" if IS_AWS_LAMBDA else "")


def handler(event, context):
    """
    AWS Lambda handler function using Mangum adapter.
    Translates AWS API Gateway events to ASGI for FastAPI execution.
    """
    return asgi_handler(event, context)