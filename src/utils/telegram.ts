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

const telegramApi = async (method: string, body: object) => {
  const token = ENV.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN is not set");
  }
  try {
    const { data } = await axios.post(`https://api.telegram.org/bot${token}/${method}`, body, { timeout: 10000 });
    return data?.result;
  } catch (error: any) {
    // The URL holds the token, so never pass axios' error on as it is
    throw new Error(`Telegram ${method} failed: ${JSON.stringify(error?.response?.data || error?.message)}`);
  }
};

// Like sendTelegramMessage, but returns the id of the sent message and throws when it can't be sent.
// replyTo makes it a reply to that message of the owner's chat.
export const sendTelegramMessageWithId = async (html: string, replyTo?: number): Promise<number> => {
  if (!ENV.TELEGRAM_CHAT_ID) {
    throw new Error("TELEGRAM_CHAT_ID is not set");
  }
  const result = await telegramApi("sendMessage", {
    chat_id: ENV.TELEGRAM_CHAT_ID,
    parse_mode: "HTML",
    text: html,
    disable_web_page_preview: true,
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
  });
  return result.message_id;
};

export const TELEGRAM_WEBHOOK_PATH = "/v1/questions/telegram-webhook";

// Points the bot's webhook at this server, so the owner's replies in Telegram reach it.
// Runs at start; does nothing unless the token, the secret and the public URL are all set.
export const registerTelegramWebhook = async () => {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, BACKEND_PUBLIC_URL } = ENV;
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_WEBHOOK_SECRET || !BACKEND_PUBLIC_URL) {
    logger.info("Telegram webhook not registered: TELEGRAM_WEBHOOK_SECRET or BACKEND_PUBLIC_URL is not set");
    return;
  }
  try {
    await telegramApi("setWebhook", {
      url: `${BACKEND_PUBLIC_URL.replace(/\/+$/, "")}${TELEGRAM_WEBHOOK_PATH}`,
      secret_token: TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ["message"],
    });
    logger.info("Telegram webhook registered");
  } catch (error: any) {
    logger.info("Could not register the Telegram webhook:", error?.message);
  }
};
