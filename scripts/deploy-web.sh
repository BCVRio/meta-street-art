#!/usr/bin/env sh
# Publishes dist/web to the gh-pages branch (GitHub Pages → https://spraypath.bcvr.io).
set -e
cd "$(dirname "$0")/.."
[ -d dist/web ] || ./scripts/package-web.sh
rm -rf dist/gh-pages && mkdir -p dist/gh-pages && cd dist/gh-pages
git init -q && git checkout -q -b gh-pages
cp -r ../web/. .
git add -A >/dev/null && git -c user.name="SprayPath deploy" -c user.email="deploy@bcvr.io" commit -qm "Deploy $(date -u +%Y-%m-%dT%H:%MZ) from $(git -C ../.. rev-parse --short HEAD)"
git push -f "$(git -C ../.. remote get-url origin)" gh-pages:gh-pages
echo "deployed gh-pages"
