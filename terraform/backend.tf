# Keeps Terraform state in S3. The bucket is created by ../terraform-state, and
# scripts/deploy.sh and scripts/destroy.sh pass its name, because it contains
# the AWS account ID. Workspaces keep dev, test and prod apart in the bucket.
terraform {
  backend "s3" {
    key          = "twin/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}
