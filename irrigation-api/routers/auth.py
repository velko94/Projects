"""
Authentication router handling user registration and login endpoints.
Includes strict Pydantic data validation for usernames and passwords,
along with Rate Limiting protection against brute-force attacks.
"""

import base64
import json
import re

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field, field_validator
from pydantic_core import PydanticCustomError
from slowapi import Limiter
from slowapi.util import get_remote_address

import utils
from backend.users import login_user, register_user


def get_token_or_ip_key(request: Request) -> str:
    """Identifies requests by JWT subject/username or token, falling back to client IP."""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.removeprefix("Bearer ").strip()
        if token:
            try:
                parts = token.split(".")
                if len(parts) >= 2:
                    padded = parts[1] + "=" * (-len(parts[1]) % 4)
                    payload = json.loads(base64.urlsafe_b64decode(padded))
                    subject = payload.get("sub") or payload.get("username")
                    if subject:
                        return f"user:{subject}"
            except Exception:
                pass
            return f"token:{token}"
    return f"ip:{get_remote_address(request)}"


limiter = Limiter(key_func=get_token_or_ip_key, default_limits=["5/minute"])
router = APIRouter(prefix="/api/v1", tags=["Auth"])


class UserRegister(BaseModel):
    """
    Pydantic model for user registration and login payload validation.
    Enforces rules on username characters/length and password strength.
    """

    username: str = Field(...)
    password: str = Field(...)

    @field_validator("username")
    def validate_username(cls, v):  # type: ignore
        """Validates username format, length, and allowed characters (supports Latin, Cyrillic, and numbers)."""
        if not isinstance(v, str):
            raise PydanticCustomError("input_error", "Username must be a text string.")

        username_clean = v.strip()
        if not username_clean:
            raise PydanticCustomError("empty_error", "Username cannot be empty.")

        if len(username_clean) < 3:
            raise PydanticCustomError("length_error", "Username must be at least 3 characters long.")

        if not re.match(r"^[a-zA-Z0-9_\u0400-\u04FF]+$", username_clean):
            raise PydanticCustomError("value_error", "Username can only contain letters, numbers, and underscores.")
        return username_clean

    @field_validator("password")
    def validate_password(cls, v):  # type: ignore
        """Validates password length and checks against a blacklist of common weak passwords."""
        pwd_clean = v.strip()

        if len(pwd_clean) < 8:
            raise PydanticCustomError("length_error", "Password must be at least 8 characters long.")

        common_weak_passwords = ["string", "123456", "password", "admin", "12345678"]
        if pwd_clean.lower() in common_weak_passwords:
            raise PydanticCustomError("weak_password", "This password is too weak and not allowed.")

        return pwd_clean


@router.post("/register")
@limiter.limit("5/minute")
def register_user_endpoint(request: Request, user_data: UserRegister):
    utils.dummy_request_use(request)
    """
    Endpoint for registering a new user.
    Protected by a rate limit of 5 requests per minute per token/user (or IP fallback).
    """
    return register_user(user_data.username, user_data.password)


@router.post("/login")
@limiter.limit("5/minute")
def login_endpoint(request: Request, user_data: UserRegister):
    utils.dummy_request_use(request)
    """
    Endpoint for user authentication (login).
    Protected by a rate limit of 5 requests per minute per token/user (or IP fallback).
    """
    return login_user(user_data.username, user_data.password)
