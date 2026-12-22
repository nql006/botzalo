#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf '%s\n' 'bash run.sh          Chạy bot và khởi động lại sau khi tiến trình thoát.'
  printf '%s\n' 'bash run.sh --once   Chạy đúng một lần, trả về mã thoát của bot.'
}

run_once=false
case "${1:-}" in
  '') ;;
  --once) run_once=true ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || { usage >&2; exit 2; }

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
node_dir="${XDG_DATA_HOME:-$HOME/.local/share}/srcbotzalo/node22"
if [[ -x "$node_dir/bin/node" ]]; then
  export PATH="$node_dir/bin:$PATH"
fi

if [[ $(uname -s) != Linux ]]; then
  printf '%s\n' 'Script này dành cho Linux.' >&2
  exit 1
fi
if ! command -v node >/dev/null || [[ $(node --version) != v22.* ]] ||
    ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null ||
    [[ ! -d node_modules || ! -f src/index.js ]]; then
  printf '%s\n' 'Chạy bash setup-vps.sh trước để cài Node.js 22, FFmpeg và thư viện bot.' >&2
  exit 1
fi

node --input-type=module <<'NODE'
import fs from "node:fs";

try {
  const { cookie, imei, userAgent } = JSON.parse(fs.readFileSync("assets/config.json", "utf8"));
  const hasCookie = typeof cookie === "string" ? cookie.trim() : Array.isArray(cookie?.cookies) && cookie.cookies.length > 0;
  if (!hasCookie || typeof imei !== "string" || !imei.trim() || typeof userAgent !== "string" || !userAgent.trim()) {
    throw new Error("Thiếu cấu hình Zalo");
  }
} catch {
  console.error("Cần assets/config.json hợp lệ với cookie, imei và userAgent của tài khoản bot.");
  process.exit(1);
}
NODE
chmod 600 -- assets/config.json

if [[ -z "${SRCBOT_DATABASE_CONFIG:-}" && -f assets/json-data/database-linux.json ]]; then
  export SRCBOT_DATABASE_CONFIG="$PWD/assets/json-data/database-linux.json"
fi

if "$run_once"; then
  exec node src/index.js
fi

child_pid=
stop_bot() {
  trap '' INT TERM
  if [[ -n "$child_pid" ]]; then
    kill -TERM "$child_pid" 2>/dev/null || true
    wait "$child_pid" || true
  fi
  exit 0
}
trap stop_bot INT TERM

while true; do
  node src/index.js <&0 &
  child_pid=$!
  status=0
  wait "$child_pid" || status=$?
  child_pid=
  printf 'Bot đã dừng (mã %s). Khởi động lại sau 5 giây...\n' "$status"
  sleep 5 &
  child_pid=$!
  wait "$child_pid" || true
  child_pid=
done
