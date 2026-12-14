import fs from "fs/promises";
import path from "path";
import schedule from "node-schedule";
import chalk from "chalk";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, "config-anti.json");

// Khởi tạo state để lưu data và theo dõi thay đổi
const antiState = {
  data: {
    badWords: [],
    linkRegex: "",
    violations: {},
    violationsNude: {}
  },
  hasChanges: false
};

// Hàm đọc config từ file
export async function loadAntiConfig() {
  try {
    const data = await fs.readFile(configPath, "utf8");
    antiState.data = JSON.parse(data);
    console.log(chalk.green("Đã tải xong config anti service"));
  } catch (error) {
    console.error("Lỗi khi đọc file config anti:", error);
  }
}

// Hàm lưu config vào file
export async function saveAntiConfig() {
  try {
    await fs.writeFile(configPath, JSON.stringify(antiState.data, null, 2));
    antiState.hasChanges = false;
  } catch (error) {
    console.error("Lỗi khi ghi file config anti:", error);
  }
}

// Hàm cập nhật data và đánh dấu có thay đổi
export function updateAntiConfig(newData) {
  antiState.data = { ...antiState.data, ...newData };
  antiState.hasChanges = true;
}

// Khởi động schedule kiểm tra và lưu thay đổi
export async function startAntiConfigCheck() {
  await loadAntiConfig();
  const jobName = "antiConfigCheck";
  const existingJob = schedule.scheduledJobs[jobName];
  if (existingJob) {
    existingJob.cancel();
  }

  schedule.scheduleJob(jobName, "*/5 * * * * *", async () => {
    if (antiState.hasChanges) {
      await saveAntiConfig();
    }
  });

  console.log(chalk.yellow("Đã khởi động schedule kiểm tra thay đổi config anti"));
}

// Export state để các module khác có thể truy cập
export const getAntiState = () => antiState;

const DEFAULT_NOTIFY_OPTIONS = {
  warnOnDelete: true,    // Gui tin nhan canh cao khi xoa tin vi pham (Link/Spam/Quang cao)
  notifyOnToggle: true,  // Gui thong bao vao nhom khi bat/tat tinh nang tren Web Panel
  punishAction: "block", // Hinh phat khi vi pham nhieu lan: block (chan) | kick (xoa thanh vien) | none (chi xoa tin nhan)
};

export function getPunishAction() {
  const v = getNotifyOptions().punishAction;
  return v === "kick" || v === "none" ? v : "block";
}

// Xu ly thanh vien vi pham theo tuy chon. Tra ve hanh dong da ap dung.
export async function punishMember(api, threadId, uids) {
  const action = getPunishAction();
  if (action === "block") await api.blockUsers(threadId, uids);
  else if (action === "kick") await api.removeUserFromGroup(threadId, uids);
  return action;
}

export function getNotifyOptions() {
  if (!antiState.data.notifyOptions || typeof antiState.data.notifyOptions !== "object") {
    antiState.data.notifyOptions = { ...DEFAULT_NOTIFY_OPTIONS };
    antiState.hasChanges = true;
  }
  return { ...DEFAULT_NOTIFY_OPTIONS, ...antiState.data.notifyOptions };
}

export async function setNotifyOptions(patch) {
  const cur = getNotifyOptions();
  antiState.data.notifyOptions = {
    warnOnDelete: patch?.warnOnDelete !== undefined ? Boolean(patch.warnOnDelete) : cur.warnOnDelete,
    notifyOnToggle: patch?.notifyOnToggle !== undefined ? Boolean(patch.notifyOnToggle) : cur.notifyOnToggle,
    punishAction: ["block", "kick", "none"].includes(patch?.punishAction) ? patch.punishAction : cur.punishAction,
  };
  antiState.hasChanges = true;
  await saveAntiConfig();
  return antiState.data.notifyOptions;
}
