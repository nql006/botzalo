import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import WebSocket from "ws";
import { appContext } from "./src/api-zalo/context.js";
import {
  decryptResp,
  encodeAES,
  getSignKey,
  handleZaloResponse,
  makeURL,
  ParamsEncryptor,
  request,
} from "./src/api-zalo/utils.js";

const ADMIN_PHONE = process.argv[2] || "0377439246";
const DEBUG_PORT = 9222;
const API_TYPE = 30;
const API_VERSION = 649;

const CONFIG_PATH = path.join(process.cwd(), "assets", "config.json");
const ADMIN_LIST_PATH = path.join(process.cwd(), "assets", "data", "list_admin.json");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findBrowserExecutable() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path.join(localAppData, "Google\\Chrome\\Application\\chrome.exe"),
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    path.join(localAppData, "Microsoft\\Edge\\Application\\msedge.exe"),
    "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

class SimpleCDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.once("open", resolve);
      this.ws.once("error", reject);
    });
    this.ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message || "CDP error"));
          else resolve(msg.result);
        }
      } catch {}
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function waitForZaloTarget(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find(
          (t) =>
            t.type === "page" &&
            t.webSocketDebuggerUrl &&
            (t.url.includes("zalo.me") || t.url.includes("chat.zalo.me"))
        );
        if (page) return page;
      }
    } catch {}
    await sleep(500);
  }
  throw new Error("Khong ket noi duoc toi trinh duyet Zalo Web (CDP port 9222).");
}

function mapSameSite(val) {
  if (!val) return "unspecified";
  const lower = String(val).toLowerCase();
  if (lower === "none") return "no_restriction";
  if (lower === "lax") return "lax";
  if (lower === "strict") return "strict";
  return "unspecified";
}

function formatCookiesForConfig(cdpCookies) {
  return cdpCookies
    .filter((c) => c.domain && c.domain.includes("zalo.me"))
    .map((c) => ({
      domain: c.domain,
      expirationDate: c.expires && c.expires > 0 ? c.expires : undefined,
      hostOnly: !c.domain.startsWith("."),
      httpOnly: Boolean(c.httpOnly),
      name: c.name,
      path: c.path || "/",
      sameSite: mapSameSite(c.sameSite),
      secure: Boolean(c.secure),
      session: Boolean(c.session),
      storeId: "0",
      value: c.value,
    }));
}

async function captureZaloCredentials() {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error("Khong tim thay Chrome hoac Microsoft Edge tren may/VPS.");
  }

  const tempProfile = path.join(os.tmpdir(), `zalo-bot-login-${Date.now()}`);
  fs.mkdirSync(tempProfile, { recursive: true });

  console.log(`[*] Dang mo trinh duyet: ${browserPath}`);
  console.log("[*] Hay dang nhap (quet QR) tai khoan Zalo lam BOT tren cua so vua mo...");
  console.log("    (Script se tu dong lay Cookie + IMEI ngay khi dang nhap thanh cong)\n");

  const child = spawn(
    browserPath,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${tempProfile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "https://chat.zalo.me",
    ],
    { stdio: "ignore", detached: false }
  );

  let cdp = null;
  try {
    const target = await waitForZaloTarget();
    cdp = new SimpleCDP(target.webSocketDebuggerUrl);

    while (true) {
      if (child.exitCode !== null) {
        throw new Error("Trinh duyet da bi dong truoc khi hoan tat dang nhap.");
      }

      try {
        const { cookies } = await cdp.send("Network.getCookies", {
          urls: ["https://chat.zalo.me", "https://zalo.me"],
        });

        const hasZpwSek = cookies.some((c) => c.name === "zpw_sek" && c.value);
        const hasZpsid = cookies.some((c) => c.name === "zpsid" && c.value);

        if (hasZpwSek && hasZpsid) {
          const evalRes = await cdp.send("Runtime.evaluate", {
            expression:
              "JSON.stringify({ imei: localStorage.getItem('z_uuid') || '', userAgent: navigator.userAgent })",
            returnByValue: true,
          });
          const rawVal = evalRes?.result?.value;
          if (rawVal) {
            const { imei, userAgent } = JSON.parse(rawVal);
            if (imei) {
              const formattedCookies = formatCookiesForConfig(cookies);
              return {
                cookie: {
                  url: "https://chat.zalo.me",
                  cookies: formattedCookies,
                },
                imei,
                userAgent,
              };
            }
          }
        }
      } catch {}

      await sleep(1500);
    }
  } finally {
    if (cdp) cdp.close();
    try {
      child.kill();
    } catch {}
    await sleep(800);
    try {
      fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch {}
  }
}

async function loginZaloAndFindUid(credentials, phoneNumber) {
  appContext.imei = credentials.imei;
  appContext.cookie = credentials.cookie.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  appContext.userAgent = credentials.userAgent;
  appContext.language = "vi";

  const data = {
    computer_name: "Web",
    imei: appContext.imei,
    language: appContext.language,
    ts: Date.now(),
  };

  const encryptor = new ParamsEncryptor({
    type: API_TYPE,
    imei: data.imei,
    firstLaunchTime: Date.now(),
  });
  const encryptedKey = encryptor.getEncryptKey();
  const encodedData = ParamsEncryptor.encodeAES(encryptedKey, JSON.stringify(data), "base64", false);
  const encParams = encryptor.getParams();

  const params = {
    ...encParams,
    params: encodedData,
    type: API_TYPE,
    client_version: API_VERSION,
  };
  params.signkey = getSignKey("getlogininfo", params);

  const loginRes = await request(
    makeURL("https://wpa.chat.zalo.me/api/login/getLoginInfo", { ...params, nretry: 0 })
  );
  if (!loginRes.ok) {
    throw new Error(`Loi dang nhap Zalo API: ${loginRes.statusText}`);
  }
  const loginJson = await loginRes.json();
  const decrypted = decryptResp(encryptedKey, loginJson.data);
  if (!decrypted || !decrypted.data || !decrypted.data.zpw_enk) {
    throw new Error("Khong lay duoc phien dang nhap tu Zalo API.");
  }

  appContext.secretKey = decrypted.data.zpw_enk;
  appContext.uid = decrypted.data.uid;
  const friendHost = decrypted.data.zpw_service_map_v3?.friend?.[0];
  if (!friendHost) {
    throw new Error("Khong tim thay endpoint friend trong zpw_service_map_v3.");
  }

  let normalizedPhone = String(phoneNumber).trim().replace(/\s+/g, "");
  if (normalizedPhone.startsWith("0")) {
    normalizedPhone = "84" + normalizedPhone.slice(1);
  }

  const serviceURL = makeURL(`${friendHost}/api/friend/profile/get`, {
    zpw_ver: API_VERSION,
    zpw_type: API_TYPE,
  });

  const findParams = {
    phone: normalizedPhone,
    avatar_size: 240,
    language: appContext.language,
    imei: appContext.imei,
    reqSrc: 40,
  };
  const encryptedFindParams = encodeAES(appContext.secretKey, JSON.stringify(findParams));
  const findRes = await request(makeURL(serviceURL, { params: encryptedFindParams }));
  const findResult = await handleZaloResponse(findRes);

  if (findResult.error && findResult.error.code != 216) {
    throw new Error(`Khong tim thay SDT ${phoneNumber}: ${findResult.error.message} (ma ${findResult.error.code})`);
  }

  return {
    botUid: String(appContext.uid),
    adminUser: findResult.data,
  };
}

async function main() {
  console.log("============================================================");
  console.log("   TU DONG LAY COOKIE / IMEI & CAP QUYEN ADMIN ZALO BOT");
  console.log("============================================================\n");

  // 1. Lay Cookie, IMEI, UserAgent tu Zalo Web
  const credentials = await captureZaloCredentials();
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(credentials, null, 2), "utf8");
  console.log("[OK] Da luu Cookie, IMEI, UserAgent vao assets/config.json");
  console.log(`     IMEI: ${credentials.imei}`);

  // 2. Xoa toan bo admin cu truoc
  fs.mkdirSync(path.dirname(ADMIN_LIST_PATH), { recursive: true });
  fs.writeFileSync(ADMIN_LIST_PATH, JSON.stringify([], null, 2), "utf8");
  console.log("[OK] Da xoa toan bo danh sach admin cu trong assets/data/list_admin.json");

  // 3. Tim UID cua SDT admin va ghi vao list_admin.json
  console.log(`[*] Dang tra cuu UID Zalo cua SDT ${ADMIN_PHONE}...`);
  try {
    const { botUid, adminUser } = await loginZaloAndFindUid(credentials, ADMIN_PHONE);
    const adminUid = adminUser?.uid || adminUser?.userId || adminUser?.id;

    if (!adminUid) {
      console.log(
        `[CANH BAO] Khong tim thay tai khoan Zalo cho SDT ${ADMIN_PHONE} (co the tai khoan tat 'Cho phep tim kiem qua SDT').`
      );
      console.log("           Danh sach admin cu da duoc xoa trang ([]). Hay bat tim kiem SDT roi chay lai: node setup-auth.js");
      process.exit(0);
    }

    const displayName = adminUser.display_name || adminUser.zalo_name || "Khong ro ten";
    fs.writeFileSync(ADMIN_LIST_PATH, JSON.stringify([String(adminUid)], null, 2), "utf8");
    console.log(`[OK] Da cap quyen Admin cao nhat cho: ${displayName}`);
    console.log(`     SDT: ${ADMIN_PHONE} | UID: ${adminUid}`);
    console.log(`     Bot UID: ${botUid}`);
    console.log("\n[HOAN TAT] Ban da co the khoi chay bot ngay!");
    process.exit(0);
  } catch (err) {
    console.error(`[LOI] Khong the tu dong tra cuu UID cho SDT ${ADMIN_PHONE}: ${err.message}`);
    console.log("      (Cookie & IMEI da duoc luu, va danh sach admin cu da bi xoa trang.)");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[LOI]", err.message);
  process.exit(1);
});
