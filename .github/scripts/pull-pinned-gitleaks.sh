#!/usr/bin/env bash
set -euo pipefail

digest='sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'
primary="ghcr.io/gitleaks/gitleaks@$digest"
mirror="docker.io/zricethezav/gitleaks@$digest"

# Both registries publish the identical content-addressed OCI index.
for delay in 0 5 15; do
  sleep "$delay"
  for image in "$primary" "$mirror"; do
    if timeout 60s docker pull "$image"; then
      printf 'GITLEAKS_IMAGE=%s\n' "$image" >> "$GITHUB_ENV"
      exit 0
    fi
  done
done

echo '::error::Unable to pull the pinned Gitleaks image from either registry'
exit 1
