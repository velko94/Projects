aws_region           = "eu-central-1"
environment          = "prod"
project_name         = "smart-irrigation"
frontend_bucket_name = "irrigation-api-fe-velko-125570278217-eu-central-1-an"
lambda_zip_path      = "../aws_deploy/lambda.zip"

# [CORS] Allowed browser origins without trailing slashes
cors_origins = [
  "http://irrigation-api-fe-velko-125570278217-eu-central-1-an.s3-website.eu-central-1.amazonaws.com"
]