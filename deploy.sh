#!/usr/bin/env bash
# Build and deploy Cognotik Interview to S3 + CloudFront (interview.cognotik.com).
#
# Usage:
#   ./deploy.sh              # install, check, build, deploy
#   ./deploy.sh --infra      # also run terraform apply before deploying
#   SKIP_CHECK=1 ./deploy.sh # skip quality gate (not recommended)
set -euo pipefail

export AWS_PAGER=""
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

BUCKET="${S3_BUCKET:-${BUCKET:-interview.cognotik.com}}"
DISTRIBUTION_ID="${CLOUDFRONT_DISTRIBUTION_ID:-${DISTRIBUTION_ID:-}}"
RUN_INFRA=0

for arg in "$@"; do
  case "$arg" in
    --no-recurse) ;; # leaf repo; accepted for uniform invocation
    --infra) RUN_INFRA=1 ;;
    -h|--help) sed -n '2,/^set -/{/^set -/!p;}' "$0"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\n==> %s\n' "$*"; }
die() { echo "ERROR: $*" >&2; exit 1; }
require() { command -v "$1" >/dev/null 2>&1 || die "Required command not found: $1"; }

preflight() {
  require node
  require npm
  require aws
  aws sts get-caller-identity >/dev/null 2>&1 || die "AWS credentials are not configured"
}

resolve_distribution_id() {
  if [[ -n "$DISTRIBUTION_ID" ]]; then
    return
  fi
  if command -v terraform >/dev/null 2>&1 && [[ -d terraform ]]; then
    if [[ ! -d terraform/.terraform ]]; then
      (cd terraform && terraform init -input=false >/dev/null 2>&1) || true
    fi
    DISTRIBUTION_ID="$(cd terraform && terraform output -raw cloudfront_distribution_id 2>/dev/null || true)"
  fi
  if [[ -z "$DISTRIBUTION_ID" ]]; then
    DISTRIBUTION_ID="$(aws cloudfront list-distributions \
      --query "DistributionList.Items[?Aliases.Items && contains(Aliases.Items, '${BUCKET}')].Id | [0]" \
      --output text 2>/dev/null || true)"
    if [[ "$DISTRIBUTION_ID" == "None" ]]; then
      DISTRIBUTION_ID=""
    fi
  fi
}

infra() {
  require terraform
  log "Applying Terraform for ${BUCKET}"
  (cd terraform && terraform init -input=false && terraform apply -input=false -auto-approve)
}

main() {
  preflight
  if [[ -f package-lock.json ]]; then
    log "Installing dependencies"
    npm ci
  fi

  ./fixup.sh --no-recurse

  if [[ "${SKIP_CHECK:-0}" != "1" ]]; then
    log "Running quality gate"
    npm run check
  else
    log "Building production bundle"
    npm run build
  fi

  [[ -f dist/index.html ]] || die "Build output missing: dist/index.html"

  if [[ "$RUN_INFRA" == "1" ]]; then
    infra
  fi

  log "Uploading assets to s3://${BUCKET}/"
  aws s3 sync dist/ "s3://${BUCKET}/" \
    --delete \
    --exclude "index.html" \
    --exclude "sw.js" \
    --exclude "public/sw.js" \
    --cache-control "public,max-age=3600"
  aws s3 cp dist/index.html "s3://${BUCKET}/index.html" --cache-control "no-cache"
  aws s3 cp dist/sw.js "s3://${BUCKET}/sw.js" --cache-control "no-cache"

  resolve_distribution_id
  if [[ -n "$DISTRIBUTION_ID" ]]; then
    log "Invalidating CloudFront distribution ${DISTRIBUTION_ID}"
    aws cloudfront create-invalidation \
      --no-cli-pager \
      --distribution-id "$DISTRIBUTION_ID" \
      --paths "/*" \
      --query 'Invalidation.Id' --output text
  else
    log "WARN: CloudFront distribution ID not found; skipped invalidation"
  fi

  log "Deployed to https://${BUCKET}/"
}

main
