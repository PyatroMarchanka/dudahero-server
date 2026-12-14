import nodemailer, { Transporter } from "nodemailer";
import { ENV } from "../../config";

let transporter: Transporter | null = null;

export const isMailConfigured = () => Boolean(ENV.SMTP_HOST && ENV.SMTP_USER && ENV.SMTP_PASS);

const getTransporter = () => {
  if (!transporter) {
    const port = parseInt(ENV.SMTP_PORT || "465", 10);
    transporter = nodemailer.createTransport({
      host: ENV.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: ENV.SMTP_USER, pass: ENV.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transporter;
};

// Sends a plain text mail. Throws when mail isn't configured or the server refuses it.
export const sendMail = async (mail: { to: string; subject: string; text: string; replyTo?: string }) => {
  if (!isMailConfigured()) {
    throw new Error("Mail is not configured (SMTP_HOST, SMTP_USER, SMTP_PASS)");
  }
  await getTransporter().sendMail({
    from: ENV.MAIL_FROM || ENV.SMTP_USER,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    replyTo: mail.replyTo,
  });
};
