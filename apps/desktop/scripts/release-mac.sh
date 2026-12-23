#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
  echo "Usage: release-mac.sh <version> <node binary> <output dir>" >&2
  exit 2
fi
version="$1"
node_binary="$2"
output_dir="$3"
repo_root="$(cd "$(dirname "$0")/../../.." && pwd)"
desktop="$repo_root/apps/desktop"
config="$desktop/src-tauri/tauri.conf.json"
identity="${THE_HIVE_SIGN_IDENTITY:?THE_HIVE_SIGN_IDENTITY is required}"
key_file="${THE_HIVE_UPDATER_KEY_FILE:-$HOME/.tauri/the-hive-updater.key}"
key_password="$(security find-generic-password -a the-hive -s 'The Hive updater signing key' -w)"

configured="$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1])).version)' "$config")"
[[ "$configured" == "$version" ]] || { echo "tauri.conf.json version is $configured, expected $version" >&2; exit 1; }
[[ -f "$key_file" ]] || { echo "Updater key not found: $key_file" >&2; exit 1; }
export APPLE_SIGNING_IDENTITY="$identity"
# With these three, tauri build sends the app to Apple's notary and staples the ticket.
export APPLE_API_KEY="${APPLE_API_KEY:?APPLE_API_KEY is required}"
export APPLE_API_ISSUER="${APPLE_API_ISSUER:?APPLE_API_ISSUER is required}"
export APPLE_API_KEY_PATH="${APPLE_API_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_$APPLE_API_KEY.p8}"
THE_HIVE_GOOGLE_SECRET="$(security find-generic-password -a the-hive -s 'The Hive Google client' -w)"
export THE_HIVE_GOOGLE_SECRET
node "$desktop/scripts/prepare-runner.mjs" --node "$2"
mkdir -p "$output_dir"
output_dir="$(cd "$output_dir" && pwd)"
(
  cd "$desktop"
  export TAURI_SIGNING_PRIVATE_KEY
  TAURI_SIGNING_PRIVATE_KEY="$(cat "$key_file")"
  export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$key_password"
  npx tauri build --bundles app,dmg --config src-tauri/tauri.release.conf.json
)
bundle="$desktop/src-tauri/target/release/bundle"
app="$bundle/macos/The Hive.app"
base="$output_dir/The-Hive-$version-mac-apple-silicon"
cp "$bundle/macos/The Hive.app.tar.gz" "$base.app.tar.gz"
cp "$bundle/macos/The Hive.app.tar.gz.sig" "$output_dir/mac.sig"
cp "$bundle/dmg/The Hive_${version}_aarch64.dmg" "$base.dmg"

# Tauri notarizes the app inside, not the disk image around it.
xcrun notarytool submit "$base.dmg" --key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER" --wait --timeout 1h
xcrun stapler staple "$base.dmg"

node "$desktop/scripts/verify-update.mjs" "$base.app.tar.gz" "$output_dir/mac.sig"
tar -xOzf "$base.app.tar.gz" "The Hive.app/Contents/Info.plist" > "$output_dir/update.plist"
update_version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$output_dir/update.plist")"
rm "$output_dir/update.plist"
[[ "$update_version" == "$version" ]] || { echo "update file holds version $update_version" >&2; exit 1; }

mount="$(mktemp -d)"
mounted=0
cleanup() {
  if [[ "$mounted" -eq 1 ]]; then hdiutil detach "$mount" -quiet || true; fi
  rmdir "$mount" 2>/dev/null || true
}
trap cleanup EXIT
hdiutil attach "$base.dmg" -readonly -nobrowse -mountpoint "$mount" -quiet
mounted=1
ditto "$mount/The Hive.app" "$output_dir/The Hive.app"
hdiutil detach "$mount" -quiet
mounted=0
codesign --verify --deep --strict "$output_dir/The Hive.app"
xcrun stapler validate "$output_dir/The Hive.app"
spctl --assess --type execute "$output_dir/The Hive.app"
actual="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$output_dir/The Hive.app/Contents/Info.plist")"
[[ "$actual" == "$version" ]] || { echo "packaged app version is $actual, expected $version" >&2; exit 1; }
"$output_dir/The Hive.app/Contents/Resources/resources/runner/node" "$output_dir/The Hive.app/Contents/Resources/resources/runner/main.mjs" --self-test
ls -lh "$base.app.tar.gz" "$output_dir/mac.sig" "$base.dmg"
