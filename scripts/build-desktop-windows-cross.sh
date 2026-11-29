#!/usr/bin/env bash
# Requires LLVM/cargo-xwin/MSVC Rust target setup; changes no system packages or rustup settings.
set -euo pipefail
repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"
for tool in node npm cargo cargo-xwin clang-cl lld-link llvm-rc; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'Missing cross-build tool: %s\nSee docs_devel/desktop-windows-check.md\n' "$tool" >&2
    exit 1
  fi
done
# cargo-xwin supplies the CRT policy. Avoid conflicting UCRT exclusions from
# tauri-build's static_vcruntime helper, without changing native Windows builds.
export TAURI_CONFIG="$(node --input-type=module -e 'const c=JSON.parse(process.env.TAURI_CONFIG||"{}");c.build??={};c.build.windows??={};c.build.windows.staticVCRuntime=false;process.stdout.write(JSON.stringify(c));')"
npm run build:desktop
cargo xwin build --release --locked --target x86_64-pc-windows-msvc --manifest-path src-tauri/Cargo.toml -j "${TABLETOP_BUILD_JOBS:-3}"
target_dir="${CARGO_TARGET_DIR:-$repo_root/src-tauri/target}"
printf '\nWindows executable: %s/x86_64-pc-windows-msvc/release/tabletop-desktop.exe\n' "$target_dir"
