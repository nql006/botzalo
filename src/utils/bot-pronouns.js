import { isAdmin } from "../index.js";

export function getBotPronouns(message) {
  const userId = message?.data?.uidFrom;
  if (userId != null && isAdmin(userId, message.threadId)) {
    return { self: "con", selfCapitalized: "Con", recipient: "bố", recipientCapitalized: "Bố" };
  }

  return { self: "bố", selfCapitalized: "Bố", recipient: "con", recipientCapitalized: "Con" };
}
