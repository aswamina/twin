# Creates the IAM role that GitHub Actions uses to deploy, without stored AWS keys.
# Run once per AWS account, from this folder:
#
#   terraform init
#   terraform apply
#
# It is separate from ../terraform so that deploying or destroying an
# environment can never touch this role.

terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}

data "aws_caller_identity" "current" {}

locals {
  # GitHub repositories created after July 15, 2026 identify themselves to AWS
  # as owner@owner-id/repo@repo-id. The IDs come from
  # https://api.github.com/repos/aswamina/twin
  github_repository = "aswamina@9165565/twin@1507498131"

  account_id = data.aws_caller_identity.current.account_id

  # The Lambda roles that ../terraform creates, such as twin-dev-lambda-role
  lambda_role_arns = "arn:aws:iam::${local.account_id}:role/twin-*-lambda-role"
}

# GitHub OIDC Provider
# An AWS account can only have one of these. If it already exists, import it:
# terraform import aws_iam_openid_connect_provider.github arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]

  # AWS no longer relies on this value for GitHub, so it does not need updating
  thumbprint_list = ["1b511abead59c6ce207077c0bf0e0043b1382612"]
}

# IAM Role for GitHub Actions
resource "aws_iam_role" "github_actions" {
  name = "github-actions-twin-deploy"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Federated = aws_iam_openid_connect_provider.github.arn
        }
        Action = "sts:AssumeRoleWithWebIdentity"
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
            # Only jobs on the main branch, or jobs that use one of these GitHub environments
            "token.actions.githubusercontent.com:sub" = [
              "repo:${local.github_repository}:ref:refs/heads/main",
              "repo:${local.github_repository}:environment:dev",
              "repo:${local.github_repository}:environment:test",
              "repo:${local.github_repository}:environment:prod",
            ]
          }
        }
      }
    ]
  })

  tags = {
    Name       = "GitHub Actions Deploy Role"
    Repository = "aswamina/twin"
    ManagedBy  = "terraform"
  }
}

# Attach necessary policies
resource "aws_iam_role_policy_attachment" "github" {
  for_each = toset([
    "AWSLambda_FullAccess",
    "AmazonAPIGatewayAdministrator",
    "CloudFrontFullAccess",
    "IAMReadOnlyAccess",
    "AWSCertificateManagerFullAccess", # only used with a custom domain
    "AmazonRoute53FullAccess",         # only used with a custom domain
  ])

  policy_arn = "arn:aws:iam::aws:policy/${each.value}"
  role       = aws_iam_role.github_actions.name
}

# Custom policy for additional permissions
resource "aws_iam_role_policy" "github_additional" {
  name = "github-actions-additional"
  role = aws_iam_role.github_actions.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # The app's buckets and the Terraform state bucket
        Sid    = "TwinBuckets"
        Effect = "Allow"
        Action = "s3:*"
        Resource = [
          "arn:aws:s3:::twin-*",
          "arn:aws:s3:::twin-*/*",
        ]
      },
      {
        Sid    = "ManageLambdaRoles"
        Effect = "Allow"
        Action = [
          "iam:CreateRole",
          "iam:DeleteRole",
          "iam:PutRolePolicy",
          "iam:DeleteRolePolicy",
          "iam:UpdateAssumeRolePolicy",
          "iam:PassRole",
          "iam:TagRole",
          "iam:UntagRole",
        ]
        Resource = local.lambda_role_arns
      },
      {
        # Only the AWS policies that ../terraform/lambda.tf attaches
        Sid      = "AttachLambdaPolicies"
        Effect   = "Allow"
        Action   = ["iam:AttachRolePolicy", "iam:DetachRolePolicy"]
        Resource = local.lambda_role_arns
        Condition = {
          ArnEquals = {
            "iam:PolicyARN" = [
              "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole",
              "arn:aws:iam::aws:policy/AmazonBedrockFullAccess",
            ]
          }
        }
      },
    ]
  })
}

output "github_actions_role_arn" {
  value = aws_iam_role.github_actions.arn
}
