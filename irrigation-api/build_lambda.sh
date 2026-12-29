#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

DEPLOY_DIR="infra/aws_deploy"
PKG_DIR="$DEPLOY_DIR/package"
ZIP_FILE="$DEPLOY_DIR/lambda.zip"
LOG_FILE="$DEPLOY_DIR/build_lambda.log"

mkdir -p "$DEPLOY_DIR"
: > "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "--- Cleaning up old caches and archives ---"
rm -f "$ZIP_FILE"
rm -rf "$PKG_DIR"
rm -f $ZIP_FILE.base64sha256
find . -maxdepth 3 -type d -name "__pycache__" -exec rm -rf {} +
find . -maxdepth 3 -name "*.pyc" -delete

# Install AWS-compatible dependencies into the package directory, excluding local/unsupported libraries
grep -vE "^(psycopg2|sqlalchemy|boto3|uvicorn|pytest|httpx|ruff|yamllint|ansible|ansible-lint|black|flake8|mypy|moto)" requirements.txt > requirements_lambda.tmp
pip install --platform manylinux2014_x86_64 --target "$PKG_DIR" --implementation cp --python-version 3.11 --only-binary=:all: -r requirements_lambda.tmp
rm requirements_lambda.tmp

echo "--- Removing unnecessary metadata and licenses to reduce package size ---"
find "$PKG_DIR" -type d -name "test*" -exec rm -rf {} + 2>/dev/null || true
find "$PKG_DIR" -type f -name "*.md" -delete 2>/dev/null || true
find "$PKG_DIR" -name "*.so" -exec strip {} + 2>/dev/null || true

find . -maxdepth 1 ! -name '.' ! -name 'infra' -exec cp -r {} "$PKG_DIR/" \;

(
  cd "$PKG_DIR"
  zip -9 -r "$SCRIPT_DIR/$ZIP_FILE" . \
    -x "*.pyc" \
    -x "*.pyi" \
    -x "tests*" \
    -x "*test_*.py" \
    -x "infra*" \
    -x "venv*" \
    -x ".venv*" \
    -x "__pycache__*" \
    -x "*__pycache__*" \
    -x "pytest*" \
    -x "frontend*" \
    -x "bin*"
)

echo "--- Cleaning up temporary build directory ---"
rm -rf "$PKG_DIR"

echo "--- Done! Lambda deployment archive size: ---"
chmod 755 "$ZIP_FILE"
ls -lh "$ZIP_FILE"
openssl dgst -sha256 -binary "$ZIP_FILE" | base64 > "$ZIP_FILE.base64sha256"