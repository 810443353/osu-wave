#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/screens
cc -std=c11 -O2 -Wall -Wextra -Werror Sources/StreamEQ.c Tests/stream-eq.c -o out/check-stream-eq
out/check-stream-eq
cp Assets.xcassets/AppIcon.appiconset/AppIcon.png out/Icon-check.png
swift ci/DistributionIcon.swift out/Icon-check.png
xcodegen generate
swiftc -O Tests/Screen.swift -o out/check-screen
bundle=com.tohrumeow.osuwave.preview
device=''
shutdown() {
  if [[ -n "$device" ]]; then xcrun simctl shutdown "$device" || true; fi
}
trap shutdown EXIT
for family in iPhone iPad; do
  device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
all_devices=json.load(sys.stdin)["devices"]
for runtime in reversed(sorted(k for k in all_devices if ".iOS-" in k)):
    for d in all_devices[runtime]:
        if d["name"].startswith(sys.argv[1]):
            print(d["udid"])
            sys.exit(0)
sys.exit("No simulator available for "+sys.argv[1])' "$family")
  xcrun simctl bootstatus "$device" -b
  xcodebuild -project Wave.xcodeproj -scheme Wave -derivedDataPath out/derived \
    -destination "id=$device" -parallel-testing-enabled NO \
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) TESTFLIGHT_INTERNAL' test
  xcrun simctl install "$device" out/derived/Build/Products/Debug-iphonesimulator/Wave.app
  data=$(xcrun simctl get_app_container "$device" "$bundle" data)
  python3 Tests/fixture.py "$data"
  screens=(library expanded playlists backup themes room)
  if [[ "$family" == iPhone ]]; then screens+=(update); fi
  for screen in "${screens[@]}"; do
    flags=("--preview-$screen")
    xcrun simctl launch --terminate-running-process "$device" "$bundle" -waveLanguage ru --preview-play "${flags[@]}"
    file="out/screens/$family-$screen.png"
    for attempt in {1..5}; do
      sleep 3
      xcrun simctl io "$device" screenshot "$file"
      if out/check-screen "$file"; then break; fi
      if [[ "$attempt" == 5 ]]; then exit 1; fi
    done
  done
  if [[ "$family" == iPad ]]; then
    # iPadOS may ignore app-requested rotation in a resizable window.
    # Rotate the actual simulated device, then open both player modes by tapping.
    xcrun simctl terminate "$device" "$bundle" || true
    test_status=0
    xcodebuild -project Wave.xcodeproj -scheme TabletChecks -derivedDataPath out/derived \
      -destination "id=$device" -parallel-testing-enabled NO -resultBundlePath out/Tablet.xcresult \
      'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) TESTFLIGHT_INTERNAL' test || test_status=$?
    xcrun xcresulttool export attachments --path out/Tablet.xcresult --output-path out/tablet
    python3 - <<'PY'
import json,shutil,struct
from pathlib import Path
src = Path("out/tablet")
pending = {"iPad-landscape", "iPad-theater", "iPad-visualizer", "iPad-idle"}
for case in json.loads((src/"manifest.json").read_text()):
    for item in case["attachments"]:
        label = item.get("suggestedHumanReadableName", "")
        for name in sorted(pending):
            if name in label:
                frame = src/item["exportedFileName"]
                w,h = struct.unpack(">II",frame.read_bytes()[16:24])
                assert w > h > 500, (name,w,h)
                shutil.copyfile(frame,Path("out/screens")/(name+".png"))
                pending.remove(name)
if pending:
    raise SystemExit("Missing landscape frames: " + ", ".join(sorted(pending)))
PY
    if [[ $test_status -ne 0 ]]; then exit "$test_status"; fi
    for frame in out/screens/iPad-{landscape,theater,visualizer,idle}.png; do
      out/check-screen "$frame"
    done
  fi
  shutdown
  device=''
done
