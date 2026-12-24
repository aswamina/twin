#!/bin/bash
set -e

# Check if environment parameter is provided
if [ $# -eq 0 ]; then
    echo "❌ Error: Environment parameter is required"
    echo "Usage: $0 <environment>"
    echo "Example: $0 dev"
    echo "Available environments: dev, test, prod"
    exit 1
fi

ENVIRONMENT=$1
PROJECT_NAME=${2:-twin}

echo "🗑️ Preparing to destroy ${PROJECT_NAME}-${ENVIRONMENT} infrastructure..."

# Navigate to terraform directory
cd "$(dirname "$0")/../terraform"

# Connect to the Terraform state in S3 (see terraform/backend.tf)
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
terraform init -input=false -backend-config="bucket=twin-terraform-state-${AWS_ACCOUNT_ID}"

# Check if workspace exists (match the whole name, not part of it)
if ! terraform workspace list | sed 's/^[* ]*//' | grep -qx "$ENVIRONMENT"; then
    echo "❌ Error: Workspace '$ENVIRONMENT' does not exist"
    echo "Available workspaces:"
    terraform workspace list
    exit 1
fi

# Select the workspace
terraform workspace select "$ENVIRONMENT"

# The workspace decides what gets destroyed, so stop if it belongs to another project
DEPLOYED=$(terraform output -raw lambda_function_name 2>/dev/null || true)
if [ -n "$DEPLOYED" ] && [ "$DEPLOYED" != "${PROJECT_NAME}-${ENVIRONMENT}-api" ]; then
    echo "❌ Error: Workspace '$ENVIRONMENT' contains '$DEPLOYED', which does not belong to project '$PROJECT_NAME'"
    exit 1
fi

# Ask before deleting anything (GitHub Actions has nobody to answer, so it skips this)
echo "⚠️  This permanently deletes ${PROJECT_NAME}-${ENVIRONMENT}, including all saved conversations."
if [ "${GITHUB_ACTIONS:-}" != "true" ]; then
    read -r -p "Type '$ENVIRONMENT' to continue: " CONFIRM
    if [ "$CONFIRM" != "$ENVIRONMENT" ]; then
        echo "Cancelled. Nothing was deleted."
        exit 1
    fi
fi

echo "📦 Emptying S3 buckets..."

# Get bucket names with account ID
FRONTEND_BUCKET="${PROJECT_NAME}-${ENVIRONMENT}-frontend-${AWS_ACCOUNT_ID}"
MEMORY_BUCKET="${PROJECT_NAME}-${ENVIRONMENT}-memory-${AWS_ACCOUNT_ID}"

# Empty frontend bucket if it exists
if aws s3 ls "s3://$FRONTEND_BUCKET" 2>/dev/null; then
    echo "  Emptying $FRONTEND_BUCKET..."
    aws s3 rm "s3://$FRONTEND_BUCKET" --recursive
else
    echo "  Frontend bucket not found or already empty"
fi

# Empty memory bucket if it exists
if aws s3 ls "s3://$MEMORY_BUCKET" 2>/dev/null; then
    echo "  Emptying $MEMORY_BUCKET..."
    aws s3 rm "s3://$MEMORY_BUCKET" --recursive
else
    echo "  Memory bucket not found or already empty"
fi

echo "🔥 Running terraform destroy..."

# Terraform reads the Lambda zip even when destroying, so create a placeholder if it is missing
if [ ! -f "../backend/lambda-deployment.zip" ]; then
    echo "Creating dummy lambda package for destroy operation..."
    echo "dummy" | zip ../backend/lambda-deployment.zip -
fi

# Run terraform destroy with auto-approve
if [ "$ENVIRONMENT" = "prod" ] && [ -f "prod.tfvars" ]; then
    terraform destroy -var-file=prod.tfvars -var="project_name=$PROJECT_NAME" -var="environment=$ENVIRONMENT" -auto-approve
else
    terraform destroy -var="project_name=$PROJECT_NAME" -var="environment=$ENVIRONMENT" -auto-approve
fi

echo "✅ Infrastructure for ${ENVIRONMENT} has been destroyed!"
echo ""
echo "💡 To remove the workspace completely, run:"
echo "   terraform workspace select default"
echo "   terraform workspace delete $ENVIRONMENT"