#!/usr/bin/env bash
set -euo pipefail

VAR_FILE="terraform.tfvars"
LOG_FILE="Terraform_LOG.txt"

# Truncate previous log and mirror stdout/stderr to both terminal and log file
: > "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

# Read a simple scalar variable value from terraform.tfvars if present
get_tfvar() {
  local key="$1"
  grep -E "^[[:space:]]*${key}[[:space:]]*=" "$VAR_FILE" 2>/dev/null \
    | head -n1 \
    | sed -E 's/^[^=]+=[[:space:]]*"?([^"#]*)"?.*/\1/' \
    | xargs || true
}

# Check whether a Terraform resource address is already present in state
in_state() {
  local addr="$1"
  terraform state list 2>/dev/null | grep -Fxq "$addr"
}

# Import a resource only if an ID/name is available and not already in state
try_import() {
  local addr="$1"
  local id="$2"

  if [ -z "$id" ]; then
    echo "SKIP (no ID found): $addr"
    return 0
  fi

  if in_state "$addr"; then
    echo "OK (already in state): $addr"
    return 0
  fi

  echo "IMPORTING: $addr -> $id"
  if terraform import -input=false -var-file="$VAR_FILE" "$addr" "$id"; then
    echo "DONE: $addr"
  else
    echo "WARN (could not import, may not exist or lack permissions): $addr ($id)"
  fi
}

# Initialize Terraform providers and backend before importing
terraform init -input=false

# 1. Load target values from terraform.tfvars
REGION="$(get_tfvar "aws_region")"
[ -n "$REGION" ] && export AWS_DEFAULT_REGION="$REGION"

ENV_NAME="$(get_tfvar "environment")"
[ -z "$ENV_NAME" ] && ENV_NAME="prod"

PROJECT_NAME="$(get_tfvar "project_name")"
[ -z "$PROJECT_NAME" ] && PROJECT_NAME="smart-irrigation"

BUCKET_NAME="$(get_tfvar "frontend_bucket_name")"

# 2. Resolve exact resource names matching dynamodb.tf and lambda_api.tf
if [ "$ENV_NAME" = "prod" ]; then
  USERS_TABLE="users"
  ZONES_TABLE="zones"
  LAMBDA_NAME="smart-irrigation-api"
  API_NAME_FILTER="my-irrigation-app-API"
else
  USERS_TABLE="users-${ENV_NAME}"
  ZONES_TABLE="zones-${ENV_NAME}"
  LAMBDA_NAME="smart-irrigation-api-${ENV_NAME}"
  API_NAME_FILTER="my-irrigation-app-API-${ENV_NAME}"
fi

LAMBDA_ROLE="${PROJECT_NAME}-lambda-role-${ENV_NAME}"
LAMBDA_DYNAMO_POLICY="${PROJECT_NAME}-dynamo-access-${ENV_NAME}"
BASIC_EXEC_ARN="arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
LAMBDA_PERM_ID="${LAMBDA_NAME}/AllowExecutionFromAPIGateway"

# 3. Import core infrastructure resources
try_import "aws_dynamodb_table.users" "$USERS_TABLE"
try_import "aws_dynamodb_table.zones" "$ZONES_TABLE"
try_import "aws_iam_role.lambda_exec" "$LAMBDA_ROLE"
try_import "aws_iam_role_policy.lambda_dynamo" "${LAMBDA_ROLE}:${LAMBDA_DYNAMO_POLICY}"
try_import "aws_iam_role_policy_attachment.lambda_basic" "${LAMBDA_ROLE}/${BASIC_EXEC_ARN}"
try_import "aws_lambda_function.api" "$LAMBDA_NAME"
try_import "aws_lambda_permission.apigw" "$LAMBDA_PERM_ID"
try_import "aws_s3_bucket.frontend" "$BUCKET_NAME"

# 4. Import S3 sub-resources if the bucket exists and is accessible
if [ -n "$BUCKET_NAME" ] && aws s3api head-bucket --bucket "$BUCKET_NAME" 2>/dev/null; then
  try_import "aws_s3_bucket_website_configuration.frontend" "$BUCKET_NAME"
  try_import "aws_s3_bucket_public_access_block.frontend" "$BUCKET_NAME"
  try_import "aws_s3_bucket_policy.frontend_public_read" "$BUCKET_NAME"
fi

# 5. Import API Gateway v2 resources (preferring existing state API ID if already imported)
API_ID=""
if in_state "aws_apigatewayv2_api.http_api"; then
  API_ID="$(terraform state show -no-color aws_apigatewayv2_api.http_api 2>/dev/null | awk -F'"' '/^[[:space:]]*id[[:space:]]*=/ {print $2; exit}' || true)"
fi
if [ -z "$API_ID" ]; then
  API_ID="$(aws apigatewayv2 get-apis --query "Items[?Name=='${API_NAME_FILTER}' || contains(Name, 'irrigation')].ApiId" --output text 2>/dev/null | awk '{print $1}' || true)"
fi

if [ -n "$API_ID" ]; then
  try_import "aws_apigatewayv2_api.http_api" "$API_ID"

  INT_ID="$(aws apigatewayv2 get-integrations --api-id "$API_ID" --query "Items[0].IntegrationId" --output text 2>/dev/null || true)"
  [ "$INT_ID" = "None" ] && INT_ID=""
  [ -n "$INT_ID" ] && try_import "aws_apigatewayv2_integration.lambda" "${API_ID}/${INT_ID}"

  ROUTE_ID="$(aws apigatewayv2 get-routes --api-id "$API_ID" --query "Items[0].RouteId" --output text 2>/dev/null || true)"
  [ "$ROUTE_ID" = "None" ] && ROUTE_ID=""
  [ -n "$ROUTE_ID" ] && try_import "aws_apigatewayv2_route.proxy" "${API_ID}/${ROUTE_ID}"

  STAGE_NAME="$(aws apigatewayv2 get-stages --api-id "$API_ID" --query "Items[0].StageName" --output text 2>/dev/null || true)"
  [ "$STAGE_NAME" = "None" ] && STAGE_NAME=""
  [ -n "$STAGE_NAME" ] && try_import "aws_apigatewayv2_stage.stage" "${API_ID}/${STAGE_NAME}"
fi

# Print final state summary
echo "--- Current Terraform state ---"
terraform state list || true

# Print if the configuration is valid after importing resources
if terraform validate; then
  echo "Configuration is valid."
else
  echo "Configuration is invalid."
  exit 1
fi