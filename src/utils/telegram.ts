import axios from "axios";
import { ENV } from "../../config";
import { logger } from "./logger";

// Escapes text for Telegram's HTML parse mode
export const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Sends a message to the owner's Telegram chat. Never throws: an alert that
// can't be sent is logged and the request that triggered it goes on.
// Does nothing when TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set.
export const sendTelegramMessage = async (html: string) => {
  const token = ENV.TELEGRAM_BOT_TOKEN;
  const chatId = ENV.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return;
  }
  try {
    await axios.post(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: chatId, parse_mode: "HTML", text: html, disable_web_page_preview: true },
      { timeout: 10000 }
    );
  } catch (error: any) {
    // The URL holds the token, so log only Telegram's answer
    logger.info("Could not send Telegram message:", error?.response?.data || error?.message);
  }
};
