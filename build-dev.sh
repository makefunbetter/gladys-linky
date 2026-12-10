#!/bin/sh
# Build the image for the Gladys "developer mode" install, with the manifest
# embedded in the io.gladysassistant.manifest label: Gladys then reads it from
# the image and the Manifest field of the install form can stay empty.
# Usage (on the machine running Gladys): sudo ./build-dev.sh
set -e
cd "$(dirname "$0")"
docker build --label "io.gladysassistant.manifest=$(cat manifest-dev.json)" -t gladys-linky:dev .
echo "Image gladys-linky:dev ready: install it from Gladys > Integrations > Developer mode."
