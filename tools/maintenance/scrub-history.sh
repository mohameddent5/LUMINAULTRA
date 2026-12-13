#!/usr/bin/env bash
# Remove the leaked .env and the large binary blobs from ALL of git history.
# ORDER MATTERS:  1) ROTATE the Neon password FIRST (history rewrite does not un-leak it)
#                 2) run this on a fresh mirror clone  3) force-push  4) everyone re-clones
set -euo pipefail
command -v git-filter-repo >/dev/null || { echo "pip install git-filter-repo"; exit 1; }
SRC="${1:?usage: scrub-history.sh https://github.com/mohameddent5/LUMINAULTRA.git}"
rm -rf scrub && git clone --mirror "$SRC" scrub && cd scrub
git filter-repo --force \
  --path .env --path-glob '**/.env' \
  --path tools/train/data/teethfrontview_seg.zip --path tools/train/data/teethfrontview_coco.zip \
  --path models/ --path assets/ --path mediapipe/ \
  --invert-paths
echo "Check size: git count-objects -vH ; then: git push --force --mirror"
