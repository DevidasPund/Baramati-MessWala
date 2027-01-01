#!/usr/bin/env bash
set -euo pipefail

# Deploy MessMate backend to Google Cloud Run (asia-south1)
# Secrets MUST already exist in Google Secret Manager before running this script.
# Default is scale-to-zero (MIN_INSTANCES=0); set MIN_INSTANCES=1 if billing/warm instance is desired.

GCP_PROJECT_ID="${GCP_PROJECT_ID:-YOUR_GCP_PROJECT_ID}"
GCP_REGION="${GCP_REGION:-asia-south1}"
AR_REPO="${AR_REPO:-messmate}"
SERVICE_NAME="${SERVICE_NAME:-messmate-backend}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
MIN_INSTANCES="${MIN_INSTANCES:-0}"
MAX_INSTANCES="${MAX_INSTANCES:-1}"

IMAGE_URI="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${AR_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"

echo "Deploying ${SERVICE_NAME} (${IMAGE_URI}) to Cloud Run (${GCP_REGION})..."
gcloud run deploy "${SERVICE_NAME}" \
  --project="${GCP_PROJECT_ID}" \
  --region="${GCP_REGION}" \
  --image="${IMAGE_URI}" \
  --platform=managed \
  --allow-unauthenticated \
  --port=8080 \
  --cpu=1 \
  --memory=512Mi \
  --min-instances="${MIN_INSTANCES}" \
  --max-instances="${MAX_INSTANCES}" \
  --concurrency=80 \
  --timeout=300 \
  --set-env-vars="NODE_ENV=production,FRONTEND_URL=https://baramati-messwala.web.app,CORS_ALLOWED_ORIGINS=https://baramati-messwala.web.app,https://baramati-messwala.firebaseapp.com,ENABLE_CRON_JOBS=false" \
  --set-secrets="DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_SECRET=JWT_SECRET:latest,SUPABASE_URL=SUPABASE_URL:latest,SUPABASE_ANON_KEY=SUPABASE_ANON_KEY:latest,SUPABASE_SERVICE_ROLE_KEY=SUPABASE_SERVICE_ROLE_KEY:latest,SCHEDULER_SHARED_SECRET=SCHEDULER_SHARED_SECRET:latest"

echo "Deployment complete. Verify /health and /api/health on the returned Service URL."
