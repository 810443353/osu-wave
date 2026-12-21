#!/bin/bash
# Build the device payload without an Apple account. Sign on the tester's PC.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out
variant=''
case "${1:-}" in
  --sideloadly) variant=SIDELOAD_PREVIEW ;;
  '') ;;
  *) echo "Usage: $0 [--sideloadly]" >&2; exit 2 ;;
esac
xcodegen generate
xcodebuild -quiet -project Wave.xcodeproj -scheme Wave -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath out/device \
  "SWIFT_ACTIVE_COMPILATION_CONDITIONS=\$(inherited) $variant" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

work=$(mktemp -d "$PWD/out/package.XXXXXXXX")
app="$work/Payload/Wave.app"
mkdir "$work/Payload"
ditto --norsrc out/device/Build/Products/Release-iphoneos/Wave.app "$app"
test -x "$app/Wave"
test -s "$app/Assets.car"
plutil -lint "$app/PrivacyInfo.xcprivacy"
test ! -e "$app/embedded.mobileprovision"
xcrun lipo "$app/Wave" -verify_arch arm64
xcrun vtool -show-build "$app/Wave" | tee out/device-platform.txt
grep -Eq 'platform[[:space:]]+IOS[[:space:]]*$' out/device-platform.txt
test -s "$app/Translations.json"
for resource in pc_stage.png pc_paper.png pc_record.png pc_gloss.png pc_mobile.png glyph_telegram.png glyph_tiktok.png; do
  test -s "$app/$resource"
done
for resource in manrope.ttf manrope_license.txt jacket0.png absolute.jpg classic_paper.png vinyl_paper.png classic_hero.png vinyl_hero.png wave_logo.png glyph_gear.png record_base.png sky_stars.png scan_texture.png jacket_gloss.png player_dots.png connect-peer.html connect-peer.js room-relay.js; do
  test -s "$app/$resource"
done
python3 - "$app/Info.plist" <<'PY'
import plistlib, sys
with open(sys.argv[1], 'rb') as f:
    info = plistlib.load(f)
assert info['CFBundleSupportedPlatforms'] == ['iPhoneOS']
assert set(info['UIDeviceFamily']) == {1, 2}
assert info['CFBundleExecutable'] == 'Wave'
assert set(info['CFBundleLocalizations']) == {'en','ru','ja','zh-Hans','es','fr','pt-BR','de'}
assert info['CFBundleIdentifier'] == 'com.tohrumeow.osuwave.preview'
assert 'audio' in info['UIBackgroundModes']
assert 'osuwave' in info['CFBundleURLTypes'][0]['CFBundleURLSchemes']
types = {item for doc in info['CFBundleDocumentTypes'] for item in doc['LSItemContentTypes']}
assert {'com.tohrumeow.osuwave.osz', 'com.tohrumeow.osuwave.playlist', 'com.tohrumeow.osuwave.backup', 'public.zip-archive'} <= types
print('osu!wave', info['CFBundleShortVersionString'], 'build', info['CFBundleVersion'], 'iOS', info['MinimumOSVersion'])
PY

ipa="osu-wave-ios-v$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Info.plist")-$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$app/Info.plist")-unsigned.ipa"
ditto -c -k --norsrc --keepParent "$work/Payload" "$work/$ipa"
unzip -tq "$work/$ipa"
mkdir -p out/ipa
cp "$work/$ipa" "out/ipa/$ipa"
cd out/ipa
shasum -a 256 "$ipa" | tee "$ipa.sha256"
