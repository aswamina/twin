output "api_gateway_url" {
  description = "API URL to use as NEXT_PUBLIC_API_URL in frontend/.env.production"
  value       = aws_apigatewayv2_api.main.api_endpoint
}

output "cloudfront_url" {
  description = "URL of the frontend"
  value       = "https://${aws_cloudfront_distribution.main.domain_name}"
}

output "s3_frontend_bucket" {
  description = "Bucket to upload the frontend build to"
  value       = aws_s3_bucket.frontend.id
}

output "s3_memory_bucket" {
  description = "Bucket that stores conversation memory"
  value       = aws_s3_bucket.memory.id
}

output "lambda_function_name" {
  description = "Name of the Lambda function"
  value       = aws_lambda_function.api.function_name
}

output "custom_domain_url" {
  description = "Custom domain URL, empty when no custom domain is used"
  value       = var.use_custom_domain ? "https://${var.root_domain}" : ""
}
