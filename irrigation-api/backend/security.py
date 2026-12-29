"""
Authentication and Security module.
Handles password hashing and verification using bcrypt, JWT token generation
and validation, and API key header verification for secure endpoint access.
"""

import os
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import HTTPException, Security
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer

from backend.config import API_KEY, API_KEY_NAME

# API Key header security scheme
api_key_header = APIKeyHeader(name=API_KEY_NAME, auto_error=False)


def get_password_encode(raw_password: str) -> str:
    """Hashes a raw password using bcrypt and returns its hex representation."""
    pwd_bytes = raw_password.encode("utf-8")
    hashed = bcrypt.hashpw(pwd_bytes, bcrypt.gensalt())
    return hashed.hex()


def get_password_decode(hashed) -> str:
    """Decodes a bcrypt hashed password bytes object into a string."""
    decode_pwd = hashed.decode("utf-8")
    return decode_pwd


def check_pwd(raw_password: str, hex_from_db: str) -> bool:
    """Verifies a raw password against a stored hex-encoded bcrypt hash."""
    try:
        hashed_bytes = bytes.fromhex(hex_from_db)
        return bcrypt.checkpw(raw_password.encode("utf-8"), hashed_bytes)
    except (ValueError, TypeError):
        return False


# JWT Configuration settings
def _get_jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET", "").strip()
    if not secret:
        raise RuntimeError("JWT_SECRET environment variable is required.")
    return secret
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 5  # Updated to a standard practical session window

security_bearer = HTTPBearer()


def create_access_token(data: dict) -> str:
    """Generates a JSON Web Token (JWT) containing the provided payload data."""
    to_encode = data.copy()
    expire = datetime.now(UTC) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, _get_jwt_secret(), algorithm=ALGORITHM)


def verify_jwt_token(credentials: HTTPAuthorizationCredentials = Security(security_bearer)) -> str:
    """Validates the Bearer JWT token from the authorization header and extracts the username."""
    token = credentials.credentials
    try:
        payload = jwt.decode(token, _get_jwt_secret(), algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not isinstance(username, str) or not username.strip():
            raise HTTPException(status_code=401, detail="Invalid token payload")
        return username.strip()
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token has expired") from None
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Could not validate token") from None


def verify_api_key(header_key: str = Security(api_key_header)) -> str:
    """Validates the custom API key passed via the request header."""
    if not header_key or header_key.strip().lower() != API_KEY.strip().lower():
        raise HTTPException(status_code=401, detail="Invalid or missing API key")
    return header_key
