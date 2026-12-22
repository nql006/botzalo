#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'HELP'
Dùng trên Ubuntu/Debian:
  bash setup-vps.sh                 Cài Node.js, FFmpeg và thư viện bot.
  bash setup-vps.sh --with-mariadb  Cài thêm MariaDB và tạo tài khoản riêng cho bot.

Sau khi chép assets/config.json chứa phiên Zalo của bot, chạy bash run.sh.
HELP
}

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

with_mariadb=false
case "${1:-}" in
  '') ;;
  --with-mariadb) with_mariadb=true ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || { usage >&2; exit 2; }

[[ $(uname -s) == Linux ]] || fail 'Script setup này dành cho Linux.'
command -v apt-get >/dev/null || fail 'Cần hệ thống Ubuntu/Debian có apt-get.'

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
[[ -f package.json && -f package-lock.json && -f src/index.js ]] ||
  fail 'Hãy đặt script ở thư mục gốc của source bot.'

as_root=()
if (( EUID != 0 )); then
  command -v sudo >/dev/null || fail 'Cần sudo để cài các gói hệ thống.'
  as_root=(sudo)
fi

packages=(ca-certificates curl xz-utils git ffmpeg python3 make g++ pkg-config
  libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev)
if "$with_mariadb"; then
  packages+=(mariadb-server)
fi

printf '%s\n' 'Đang cài các gói hệ thống...'
"${as_root[@]}" apt-get update
"${as_root[@]}" apt-get install -y --no-install-recommends "${packages[@]}"

node_dir="${XDG_DATA_HOME:-$HOME/.local/share}/srcbotzalo"
if [[ -x "$node_dir/node22/bin/node" ]]; then
  export PATH="$node_dir/node22/bin:$PATH"
fi

if ! command -v node >/dev/null || [[ $(node --version) != v22.* ]] || ! command -v npm >/dev/null; then
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) fail 'Tự cài Node.js 22 cho kiến trúc CPU này rồi chạy lại setup.' ;;
  esac

  printf '%s\n' 'Đang cài Node.js 22 từ nodejs.org...'
  mkdir -p -- "$node_dir"
  work_dir=$(mktemp -d "$node_dir/download.XXXXXX")
  trap 'rm -rf -- "$work_dir"' EXIT

  node_dist=https://nodejs.org/dist
  curl -fsSL --proto '=https' --retry 3 -o "$work_dir/SHASUMS256.txt" \
    "$node_dist/latest-v22.x/SHASUMS256.txt"
  archive=$(awk -v arch="$arch" '$2 ~ ("^node-v22\\.[0-9]+\\.[0-9]+-linux-" arch "\\.tar\\.xz$") { print $2; exit }' "$work_dir/SHASUMS256.txt")
  [[ -n "$archive" ]] || fail 'Không tìm thấy bản Node.js 22 cho CPU này.'
  checksum=$(awk -v archive="$archive" '$2 == archive { print $1; exit }' "$work_dir/SHASUMS256.txt")
  [[ "$checksum" =~ ^[[:xdigit:]]{64}$ ]] || fail 'Mã kiểm tra tải xuống của Node.js không hợp lệ.'

  release="${archive%.tar.xz}"
  version="${release#node-}"
  version="${version%-linux-$arch}"
  curl -fsSL --proto '=https' --retry 3 -o "$work_dir/$archive" "$node_dist/$version/$archive"
  (cd -- "$work_dir" && printf '%s  %s\n' "$checksum" "$archive" | sha256sum --check --status) ||
    fail 'Tệp Node.js tải xuống không khớp mã kiểm tra.'

  if [[ ! -x "$node_dir/$release/bin/node" ]]; then
    mkdir -- "$work_dir/runtime"
    tar -xJf "$work_dir/$archive" -C "$work_dir/runtime" --strip-components=1
    mv -T -- "$work_dir/runtime" "$node_dir/$release"
  fi
  ln -sfnT -- "$release" "$node_dir/node22"
  export PATH="$node_dir/node22/bin:$PATH"
fi

printf 'Đang cài thư viện bot bằng %s...\n' "$(node --version)"
JOBS="${JOBS:-1}" npm ci --no-audit --no-fund
node --input-type=module -e 'await import("canvas"); await import("sharp"); await import("diskusage");'

mkdir -p -- assets/temp logs assets/web-config
database_config=assets/json-data/database-linux.json
node --input-type=module - "$with_mariadb" "$database_config" <<'NODE'
import fs from "node:fs";
import { randomBytes } from "node:crypto";

function writeConfigIfAbsent(file, config) {
  if (fs.existsSync(file)) return;
  const temporary = file + "." + randomBytes(6).toString("hex");
  fs.writeFileSync(temporary, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  try {
    fs.linkSync(temporary, file);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  } finally {
    fs.unlinkSync(temporary);
  }
}

writeConfigIfAbsent("assets/web-config/panel-config.json", {
  host: "127.0.0.1",
  port: 3300,
  username: "admin",
  password: randomBytes(24).toString("hex"),
});

if (process.argv[2] === "true" && !fs.existsSync(process.argv[3])) {
  const defaults = JSON.parse(fs.readFileSync("assets/json-data/database-config.json", "utf8"));
  if (typeof defaults.database !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(defaults.database)) {
    console.error("Tên database trong assets/json-data/database-config.json không hợp lệ.");
    process.exit(1);
  }
  writeConfigIfAbsent(process.argv[3], {
    ...defaults,
    host: "127.0.0.1",
    port: 3306,
    user: "srcbot_" + randomBytes(6).toString("hex"),
    password: randomBytes(24).toString("hex"),
  });
}
NODE

if "$with_mariadb"; then
  printf '%s\n' 'Đang chuẩn bị MariaDB...'
  if [[ -d /run/systemd/system ]]; then
    "${as_root[@]}" systemctl enable --now mariadb
  else
    "${as_root[@]}" service mariadb start
  fi

  node --input-type=module - "$database_config" <<'NODE' | "${as_root[@]}" mariadb --protocol=socket --batch
import fs from "node:fs";

const { host, port, database, user, password } = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (host !== "127.0.0.1" || port !== 3306 || typeof database !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(database) ||
    !/^srcbot_[0-9a-f]{12}$/.test(user) || !/^[0-9a-f]{48}$/.test(password)) {
  console.error("Cấu hình MariaDB cục bộ không đúng định dạng do setup tạo.");
  process.exit(1);
}

const schema = "`" + database + "`";
const grantSchema = "`" + database.replaceAll("_", "\\_") + "`";
const account = "'" + user + "'@'127.0.0.1'";
console.log(`CREATE DATABASE IF NOT EXISTS ${schema} CHARACTER SET utf8mb4;`);
console.log(`CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY '${password}';`);
console.log(`GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX ON ${grantSchema}.* TO ${account};`);
NODE

  node --input-type=module - "$database_config" <<'NODE'
import fs from "node:fs";
import mysql from "mysql2/promise";

try {
  const { host, port, database, user, password } = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const connection = await mysql.createConnection({ host, port, database, user, password });
  await connection.end();
} catch (error) {
  console.error("Không kết nối được MariaDB bằng tài khoản bot:", error.code || error.name);
  process.exit(1);
}
NODE
else
  printf '%s\n' 'Nếu dùng DB sẵn có, lưu cấu hình kết nối vào assets/json-data/database-linux.json.'
fi

if [[ ! -s assets/config.json ]]; then
  printf '%s\n' 'Chép assets/config.json chứa phiên đăng nhập Zalo của bot lên VPS.'
fi

printf '%s\n' 'Setup xong. Chạy bash run.sh để khởi động bot.'
