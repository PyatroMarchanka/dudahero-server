import express from "express";
import crypto from "crypto";
import { ENV, MAIN_FRONTEND_URL } from "../../config";
import { QuestionModel } from "../mongo/schemas/question";
import setupMongooseConnection from "../mongo/connect";
import { escapeHtml, sendTelegramMessageWithId, TELEGRAM_WEBHOOK_PATH } from "../utils/telegram";
import { isMailConfigured, sendMail } from "../utils/mailer";
import { clientIp, createRateLimiter } from "../utils/rateLimit";
import { logger } from "../utils/logger";

export const questionsRouter = express.Router();

const MAX_MESSAGE = 3000;
const MAX_NAME = 100;
const MAX_EMAIL = 254;
// Format only: something@something.tld, no spaces
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Per visitor: 5 questions in 10 minutes and 20 a day. All visitors together: 60 an hour,
// so a flood from many addresses still can't bury the owner's Telegram.
const perIpShort = createRateLimiter(5, 10 * 60 * 1000);
const perIpDay = createRateLimiter(20, 24 * 60 * 60 * 1000);
const allVisitors = createRateLimiter(60, 60 * 60 * 1000);

const optionalString = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export const isValidEmail = (email: string) => email.length <= MAX_EMAIL && EMAIL_RE.test(email);

// The site's "Ask a question" form. Name and email are optional; without an email no answer can be sent.
questionsRouter.post("/", async (req, res) => {
  const body = req.body || {};
  const message = optionalString(body.message);
  const name = optionalString(body.name);
  const email = optionalString(body.email).toLowerCase();
  const language = optionalString(body.language).slice(0, 5);
  const page = optionalString(body.page).slice(0, 200);

  if (!message || message.length > MAX_MESSAGE) {
    return res.status(400).send({ error: "invalid_message" });
  }
  if (name.length > MAX_NAME) {
    return res.status(400).send({ error: "invalid_name" });
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).send({ error: "invalid_email" });
  }
  // Honeypot: a field people never see. Bots that fill it are told it went through.
  if (optionalString(body.website)) {
    return res.status(200).send({ ok: true });
  }

  const ip = clientIp(req);
  if (!perIpShort(ip) || !perIpDay(ip) || !allVisitors("all")) {
    return res.status(429).send({ error: "too_many" });
  }

  try {
    await setupMongooseConnection();
    const question = await QuestionModel.create({
      name: name || undefined,
      email: email || undefined,
      message,
      language: language || undefined,
      page: page || undefined,
      replies: [],
    });

    const lines = [
      "❓ <b>New question</b>",
      "",
      `<b>From:</b> ${escapeHtml(name || "Anonymous")}`,
      email ? `<b>Email:</b> ${escapeHtml(email)}` : "<b>Email:</b> none, so no answer can be sent",
      [language && `Language: ${escapeHtml(language)}`, page && `Page: ${escapeHtml(page)}`]
        .filter(Boolean)
        .join(" · "),
      "",
      escapeHtml(message),
    ].filter((line, i) => line !== "" || i === 1 || i === 5);
    if (email) {
      lines.push("", "<i>Reply to this message to answer by email.</i>");
    }

    const telegramMessageId = await sendTelegramMessageWithId(lines.join("\n"));
    question.telegramMessageId = telegramMessageId;
    await question.save();
    res.status(200).send({ ok: true });
  } catch (error: any) {
    logger.info("Could not deliver a question:", error?.message || error);
    res.status(500).send({ error: "not_sent" });
  }
});

const mailTexts: Record<string, { subject: string; hello: (name?: string) => string; yourQuestion: string }> = {
  en: {
    subject: "Answer to your question on Duda Hero",
    hello: (name) => `Hello${name ? `, ${name}` : ""}!`,
    yourQuestion: "Your question:",
  },
  be: {
    subject: "Адказ на ваша пытанне на Duda Hero",
    hello: (name) => `Вітаю${name ? `, ${name}` : ""}!`,
    yourQuestion: "Ваша пытанне:",
  },
  pl: {
    subject: "Odpowiedź na Twoje pytanie w Duda Hero",
    hello: (name) => `Cześć${name ? `, ${name}` : ""}!`,
    yourQuestion: "Twoje pytanie:",
  },
};

const quote = (text: string) =>
  text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

const secretMatches = (given: unknown) => {
  const expected = ENV.TELEGRAM_WEBHOOK_SECRET;
  if (!expected || typeof given !== "string") return false;
  // Uint8Array, not Buffer: the Docker build's TypeScript rejects Buffer here
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const tellOwner = (html: string, replyTo: number) =>
  sendTelegramMessageWithId(html, replyTo).catch((error) =>
    logger.info("Could not answer the owner in Telegram:", error?.message)
  );

// Telegram may send an update again if it thinks it wasn't delivered
const seenUpdates = new Set<number>();

const handleOwnerReply = async (update: any) => {
  const msg = update?.message;
  if (!msg || String(msg.chat?.id) !== String(ENV.TELEGRAM_CHAT_ID)) return;
  const repliedTo = msg.reply_to_message?.message_id;
  if (!repliedTo) return;

  await setupMongooseConnection();
  const question = await QuestionModel.findOne({ telegramMessageId: repliedTo });
  if (!question) return; // a reply to something else, like a review alert

  if (!question.email) {
    await tellOwner("⚠️ This question has no email, so the reply can't be sent.", msg.message_id);
    return;
  }
  const text: string | undefined = msg.text || msg.caption;
  if (!text) {
    await tellOwner("⚠️ Only text replies can be sent by email.", msg.message_id);
    return;
  }
  if (!isMailConfigured()) {
    await tellOwner("⚠️ Mail is not set up on the server (SMTP settings), so the reply was not sent.", msg.message_id);
    return;
  }

  const t = mailTexts[question.language || ""] || mailTexts.en;
  const site = MAIN_FRONTEND_URL || "https://dudahero.org";
  try {
    await sendMail({
      to: question.email,
      subject: t.subject,
      text: [t.hello(question.name), "", text, "", `Duda Hero · ${site}`, "", t.yourQuestion, quote(question.message)].join(
        "\n"
      ),
    });
    question.replies.push({ text, sentAt: new Date() });
    await question.save();
    await tellOwner(`✅ Sent to ${escapeHtml(question.email)}`, msg.message_id);
  } catch (error: any) {
    logger.info("Could not email a reply:", error?.message);
    await tellOwner(`❌ Could not send the email: ${escapeHtml(String(error?.message || error))}`, msg.message_id);
  }
};

// Telegram calls this for the bot's updates. Only calls carrying the secret are taken,
// and only messages from the owner's chat are acted on.
questionsRouter.post(TELEGRAM_WEBHOOK_PATH.replace("/v1/questions", ""), async (req, res) => {
  if (!secretMatches(req.headers["x-telegram-bot-api-secret-token"])) {
    return res.status(401).end();
  }
  // Answer at once; Telegram retries slow or failed calls
  res.status(200).end();

  const updateId = req.body?.update_id;
  if (typeof updateId === "number") {
    if (seenUpdates.has(updateId)) return;
    seenUpdates.add(updateId);
    if (seenUpdates.size > 1000) seenUpdates.clear();
  }
  try {
    await handleOwnerReply(req.body);
  } catch (error: any) {
    logger.info("Telegram webhook failed:", error?.message || error);
  }
});
