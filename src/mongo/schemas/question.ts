import { model, Schema } from "mongoose";

// A question or report sent from the site's "Ask a question" form
export interface IQuestion {
  name?: string;
  email?: string;
  message: string;
  language?: string;
  page?: string;
  // The message in the owner's Telegram chat, so a reply to it can be matched to this question
  telegramMessageId?: number;
  replies: { text: string; sentAt: Date }[];
  createdAt?: Date;
}

const questionSchema = new Schema<IQuestion>(
  {
    name: { type: String },
    email: { type: String },
    message: { type: String, required: true },
    language: { type: String },
    page: { type: String },
    telegramMessageId: { type: Number, index: true },
    replies: [{ text: String, sentAt: Date }],
  },
  { timestamps: true }
);

export const QuestionModel = model<IQuestion>("questions", questionSchema, "questions");
