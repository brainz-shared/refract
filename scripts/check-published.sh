#!/bin/sh
# SPDX-License-Identifier: MPL-2.0
# Fails unless HEAD is contained in origin/master: consumers pin a commit, and a pinned commit must be public (MPL 3.2).
set -eu
git fetch --quiet origin master || { echo "cannot fetch origin/master" >&2; exit 2; }
head=$(git rev-parse HEAD)
if git merge-base --is-ancestor "$head" origin/master; then
  echo "ok: $head is on origin/master"
else
  echo "FAIL: $head is not contained in origin/master; push it before any consumer pins it" >&2
  exit 1
fi
