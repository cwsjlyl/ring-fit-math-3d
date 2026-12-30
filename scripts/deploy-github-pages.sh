#!/usr/bin/env bash
set -euo pipefail

# One-click GitHub push & GitHub Pages enable script for cwsjlyl/ring-fit-math-3d
REPO_SLUG="${1:-cwsjlyl/ring-fit-math-3d}"

echo "==> 1. Running TypeScript check & production Vite build..."
npm run build

echo "==> 2. Staging and committing changes..."
git add -A
if git diff --cached --quiet; then
  echo "No new changes to commit."
else
  git commit -m "feat: deploy Ring Fit Math 3D motion-sensing multiplication game"
fi

echo "==> 3. Pushing main branch to origin..."
git push -u origin main

if command -v gh >/dev/null 2>&1; then
  echo "==> 4. Enabling GitHub Pages (GitHub Actions source) for ${REPO_SLUG}..."
  gh api "repos/${REPO_SLUG}/pages" -X POST -f build_type="workflow" 2>/dev/null || \
    gh api "repos/${REPO_SLUG}/pages" -X PUT -f build_type="workflow" 2>/dev/null || true
  echo "==> Done! Live URL once workflow finishes: https://${REPO_SLUG%%/*}.github.io/${REPO_SLUG#*/}/"
else
  echo "==> Pushed! Next, enable GitHub Pages in GitHub Settings -> Pages -> Source: GitHub Actions."
fi
