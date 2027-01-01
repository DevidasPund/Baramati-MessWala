#!/usr/bin/env bash
set -euo pipefail

# Build and push MessMate backend image to Google Artifact Registry using Cloud Build
# Replace placeholders before running in your terminal.

GCP_PROJECT_ID="${GCP_PROJECT_ID:-YOUR_GCP_PROJECT_ID}"
GCP_REGION="${GCP_REGION:-asia-south1}"
AR_REPO="${AR_REPO:-messmate}"
SERVICE_NAME="${SERVICE_NAME:-messmate-backend}"
IMAGE_TAG="${IMAGE_TAG:-latest}"

IMAGE_URI="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${AR_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"

echo "Building and pushing ${IMAGE_URI}..."
gcloud builds submit ./backend \
  --project="${GCP_PROJECT_ID}" \
  --tag="${IMAGE_URI}"

echo "Build complete: ${IMAGE_URI}"
