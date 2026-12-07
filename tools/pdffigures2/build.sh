#!/usr/bin/env bash
# Builds tools/pdffigures2/pdffigures2.jar for local runs of the extraction/pdffigures2
# variant, from the `pdffigures2` stage of figur's Dockerfile (pinned commit).
# Needs docker. Run the jar with Java 17+.
set -euo pipefail
cd "$(dirname "$0")"

docker build --target pdffigures2 -t figur-pdffigures2-build -f ../../Dockerfile ../..
id=$(docker create figur-pdffigures2-build)
trap 'docker rm "$id" > /dev/null' EXIT
docker cp "$id:/pdffigures2.jar" pdffigures2.jar
sha256sum pdffigures2.jar
