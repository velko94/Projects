# Frontend S3 bucket: uses the existing prod bucket name or a per-environment name (e.g. acc)
resource "aws_s3_bucket" "frontend" {
  bucket = var.environment == "prod" ? "irrigation-api-fe-velko-125570278217-eu-central-1-an" : "irrigation-api-fe-velko-${var.environment}-eu-central-1"
}

# Enables S3 static website hosting and sets index.html as the default entry document
resource "aws_s3_bucket_website_configuration" "frontend" {
  bucket = aws_s3_bucket.frontend.id

  index_document {
    suffix = "index.html"
  }
}

# Disables S3 Block Public Access settings so the bucket policy can allow public reads
# Note: Once CloudFront with OAC is added later, set these back to true to restrict direct S3 access
resource "aws_s3_bucket_public_access_block" "frontend" {
  bucket = aws_s3_bucket.frontend.id

  block_public_acls       = false
  block_public_policy     = false
  ignore_public_acls      = false
  restrict_public_buckets = false
}

# Allows anonymous visitors (Principal = "*") to read objects (s3:GetObject) for website hosting
# depends_on ensures public access block changes are applied before attaching the policy
resource "aws_s3_bucket_policy" "frontend_public_read" {
  bucket     = aws_s3_bucket.frontend.id
  depends_on = [aws_s3_bucket_public_access_block.frontend]

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "PublicReadGetObject"
        Effect    = "Allow"
        Principal = "*"
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.frontend.arn}/*"
      }
    ]
  })
}

locals {
  frontend_dir   = "${path.module}/../../frontend"
  frontend_files = fileset(local.frontend_dir, "**")
}

# Uploads static frontend assets (excluding config.js, which is generated dynamically)
resource "aws_s3_object" "frontend_files" {
  for_each = {
    for f in local.frontend_files : f => f
    if !contains(["config.js", "config.example.js", "dockerfile", "nginx.conf"], lower(f))
  }

  bucket = aws_s3_bucket.frontend.id
  key    = each.value
  source = "${local.frontend_dir}/${each.value}"
  etag   = filemd5("${local.frontend_dir}/${each.value}")

  content_type = (
    endswith(each.value, ".html") ? "text/html" :
    endswith(each.value, ".css")  ? "text/css" :
    endswith(each.value, ".js")   ? "application/javascript" :
    endswith(each.value, ".json") ? "application/json" :
    endswith(each.value, ".svg")  ? "image/svg+xml" :
    endswith(each.value, ".png")  ? "image/png" :
    "application/octet-stream"
  )
}

# Generates config.js dynamically using the current API Gateway stage invoke URL
resource "aws_s3_object" "frontend_config" {
  bucket       = aws_s3_bucket.frontend.id
  key          = "config.js"
  content_type = "application/javascript"
  content      = <<-EOT
    const isLocalHost = ["localhost", "127.0.0.1", "0.0.0.0"].includes(window.location.hostname);

    window.APP_CONFIG = {
        API_URL: isLocalHost
            ? "http://localhost:8001/api/v1"
            : "${aws_apigatewayv2_stage.stage.invoke_url}/api/v1"
    };
  EOT
  etag         = md5("${aws_apigatewayv2_stage.stage.invoke_url}/api/v1")
}