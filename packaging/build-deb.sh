#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=${1:-1.0.0}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $(uname -m) == x86_64 ]] || { echo 'Expected x86_64 and version X.Y.Z' >&2; exit 1; }
name=kontur-screenshoter
desktop=ru.kontur_lite.Screenshoter
root=$PWD
electron=$root/nativephp/electron
binary=$root/nativephp/binaries/main/linux/x64/php-8.5.zip
[[ -s "$binary" ]] || { echo 'Run php artisan native:run with PHP 8.5 to download the Linux runtime.' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
pkg=$work/pkg
opt=$pkg/opt/$name
js=$opt/resources/app
build=$opt/resources/build
app=$build/app
mkdir -p "$pkg"/{DEBIAN,usr/bin,usr/share/applications,usr/share/icons/hicolor/scalable/apps} "$js" "$build/php" "$app" release
echo 'Building Electron'
(
    cd "$electron"
    if [[ ! -x node_modules/.bin/electron-vite ]]; then npm ci --no-audit --no-fund; fi
    if [[ ! -x node_modules/electron/dist/electron ]]; then node node_modules/electron/install.js; fi
    APP_PATH="$root" npm run build
    rsync -a --exclude=default_app.asar node_modules/electron/dist/ "$opt/"
    cp package.json package-lock.json "$js/"
    cp -r --parents out/main electron-plugin/dist "$js/"
    cp build/icon.png "$build/"
)
mv "$opt/electron" "$opt/$name"
# Use the Chromium sandbox helper only from the root-owned package directory.
chmod 4755 "$opt/chrome-sandbox"
(
    cd "$js"
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline
    find node_modules -type f -name "*.log" -delete
    node -e 'const fs=require("fs"),p=require("./package.json");fs.writeFileSync("package.json",JSON.stringify({name:"kontur-screenshoter",version:process.argv[1],main:p.main,type:p.type}))' "$version"
)
echo 'Preparing clean Laravel runtime'
unzip -p "$binary" php > "$build/php/php"
chmod 755 "$build/php/php"
cp vendor/nativephp/desktop/resources/build/IconTemplate*.png "$build/"
cp vendor/nativephp/desktop/resources/cacert.pem "$build/"
cp -r app artisan config routes composer.json composer.lock "$app/"
cp -r --parents bootstrap/{app,providers}.php database/migrations resources/{views/screenshots.blade.php,record.py,capture.py,shortcuts.py} public/{index.php,studio.css,studio.js,editor.js} "$app/"
mkdir -p "$app"/{bootstrap/cache,storage/framework/{views,sessions,cache},storage/app/private,storage/logs}
cat > "$app/.env" <<EOF
APP_NAME=Kontur
APP_ENV=production
APP_DEBUG=false
NATIVEPHP_APP_VERSION=$version
NATIVEPHP_APP_ID=$desktop
NATIVEPHP_UPDATER_ENABLED=false
NATIVEPHP_WATCHDOG_ENABLED=false
DB_CONNECTION=sqlite
SESSION_DRIVER=file
CACHE_STORE=file
QUEUE_CONNECTION=sync
KONTUR_DISABLE_WORKERS=true
LOG_CHANNEL=single
EOF
(
    cd "$app"
    composer install --prefer-dist --no-dev --no-interaction --no-progress --no-plugins --no-scripts --optimize-autoloader
    "$build/php/php" artisan package:discover --no-ansi >/dev/null
)
cat > "$pkg/usr/bin/$name" <<EOF
#!/bin/sh
exec /opt/$name/$name "\$@"
EOF
chmod 755 "$pkg/usr/bin/$name"
sed -e "s/^Exec=.*/Exec=\/usr\/bin\/$name/" -e "s/^Icon=.*/Icon=$name/" resources/$desktop.desktop > "$pkg/usr/share/applications/$desktop.desktop"
cp packaging/icon.svg "$pkg/usr/share/icons/hicolor/scalable/apps/$name.svg"
cat > "$pkg/DEBIAN/control" <<EOF
Package: $name
Version: $version
Section: utils
Priority: optional
Architecture: amd64
Maintainer: Kontur
Installed-Size: $(du -sk "$pkg/opt" | cut -f1)
Depends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libasound2 | libasound2t64, libgbm1, libatk-bridge2.0-0 | libatk-bridge2.0-0t64, libdrm2, libxkbcommon0, libxcomposite1, libxdamage1, libxrandr2, libxfixes3, libcups2 | libcups2t64, ca-certificates, python3, python3-gi, gir1.2-gstreamer-1.0, gstreamer1.0-pipewire, gstreamer1.0-plugins-base, gstreamer1.0-plugins-good, gstreamer1.0-plugins-ugly, xdg-desktop-portal
Recommends: xdg-desktop-portal-gnome, gnome-shell-extension-appindicator
Description: Kontur screenshot and screen recording utility
 Capture, edit and share PNG screenshots and MP4 recordings via FTP.
EOF
chmod -R go-w "$pkg"
if find "$pkg" -type f \( -name '*.sqlite*' -o -name '*.log' -o -name 'app.key' -o -name 'draft.mp4' \) | grep .; then exit 1; fi
file="${name}_${version}_amd64.deb"
dpkg-deb --root-owner-group -Zzstd -z12 --threads-max=4 --build "$pkg" "$work/$file"
mv "$work/$file" release/
(cd release && sha256sum "$file" > "$file.sha256" && sha256sum -c "$file.sha256")
