#!/bin/sh
# Replace the GitHub account placeholder in the manifest and the docs.
# Usage: ./configurer-github.sh <github-username>
set -e
[ -n "$1" ] || { echo "Usage: $0 <identifiant-github>"; exit 1; }
owner=$(printf '%s' "$1" | tr 'A-Z' 'a-z')
cd "$(dirname "$0")"
for f in gladys-assistant-integration.json README.md PUBLIER.md; do
  sed -i.bak "s/votre-compte-github/$owner/g" "$f" && rm -f "$f.bak"
done
echo "OK: docker_image = ghcr.io/$owner/gladys-linky:1.0.0"
