#!/bin/bash
# Installiert in Claude-Code-Cloud-Sitzungen das Android-SDK, damit Claude
# `./gradlew compileDebugKotlin` / `assembleDebug` selbst ausführen kann.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

SDK="$HOME/android-sdk"
CMDLINE_TOOLS_ZIP="commandlinetools-linux-13114758_latest.zip"
# compileSdk aus app/build.gradle.kts; Build-Tools = Standard von AGP 8.7
PACKAGES=("platforms;android-35" "build-tools;34.0.0")

hashes="$SDK/.session-start.sha256"
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"

  if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
    tmp="$(mktemp -d)"
    curl -fsSL -o "$tmp/tools.zip" "https://dl.google.com/android/repository/$CMDLINE_TOOLS_ZIP"
    unzip -q "$tmp/tools.zip" -d "$tmp"
    mkdir -p "$SDK/cmdline-tools"
    rm -rf "$SDK/cmdline-tools/latest"
    mv "$tmp/cmdline-tools" "$SDK/cmdline-tools/latest"
    rm -rf "$tmp"
  fi

  sdkmanager="$SDK/cmdline-tools/latest/bin/sdkmanager"
  yes | "$sdkmanager" --sdk_root="$SDK" --licenses >/dev/null || true
  "$sdkmanager" --sdk_root="$SDK" "${PACKAGES[@]}" >/dev/null

  sha256sum .claude/hooks/session-start.sh app/build.gradle.kts build.gradle.kts > "$hashes" || rm -f "$hashes"
fi

# local.properties ist per .gitignore ausgeschlossen
echo "sdk.dir=$SDK" > local.properties
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo "export ANDROID_HOME=\"$SDK\"" >> "$CLAUDE_ENV_FILE"
fi
