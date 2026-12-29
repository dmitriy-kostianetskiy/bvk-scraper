#!/usr/bin/env bash
# Fails unless Claude posted a review summary for the commit $SHA.
# Needs GH_TOKEN and the API paths PR and COMMENTS.
set -euo pipefail

workflow=.github/workflows/claude-code-review.yml

reviewed=$(gh api --paginate "$COMMENTS?per_page=100" --jq \
  ".[] | select(.user.login == \"claude[bot]\") | select(.body | contains(\"Reviewed commit: $SHA\")) | .html_url")

if [[ -n "$reviewed" ]]; then
  echo "Reviewed: $reviewed"
  exit 0
fi

# The action refuses to run when this file differs from the one on main.
changed=$(gh api --paginate "$PR/files?per_page=100" --jq '.[].filename')
if grep -qxF "$workflow" <<<"$changed"; then
  echo "::warning::Not reviewed by Claude: this pull request changes $workflow."
  exit 0
fi

echo "::error::Claude did not review commit $SHA. Re-run this job."
exit 1
