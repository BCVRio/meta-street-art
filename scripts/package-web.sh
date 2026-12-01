#!/usr/bin/env sh
# Builds dist/web/: the Zappar-free site for spraypath.bcvr.io (plain static files, any HTTPS host or GitHub Pages).
set -e
cd "$(dirname "$0")/.."
rm -rf dist/web && mkdir -p dist/web
cp index.html ar-web.html manifest.json icon.svg dist/web/
mkdir -p dist/web/js dist/web/vendor/aframe dist/web/vendor/leaflet dist/web/vendor/fonts dist/web/assets
cp js/errors.js js/data.js js/nav.js js/wiki.js js/report.js js/map-app.js js/splash.js js/webcam.js js/ar-app.js dist/web/js/
cp vendor/aframe/*.js dist/web/vendor/aframe/
cp vendor/leaflet/* dist/web/vendor/leaflet/
cp vendor/fonts/* dist/web/vendor/fonts/
cp -r assets/* dist/web/assets/
cp -r data dist/web/data
echo "spraypath.bcvr.io" > dist/web/CNAME
touch dist/web/.nojekyll
(cd dist/web && zip -qr ../spraypath-web.zip . -x '.*') 2>/dev/null || true
echo "dist/web ready ($(find dist/web -type f | wc -l) files, $(du -sh dist/web | cut -f1))"
