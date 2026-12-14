import { MAIN_FRONTEND_URL } from "../../config";
import { userApi } from "../mongo/api/user";
import { UserMelodyModel } from "../mongo/schemas/userMelody";
import { escapeHtml, sendTelegramMessage } from "./telegram";
import { logger } from "./logger";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// The ABC header field with this letter, e.g. "K" gives "Am"
const abcField = (abc: string, letter: string) =>
  abc.match(new RegExp(`^${letter}:\\s*(.+)$`, "m"))?.[1]?.trim();

const melodyDetails = (melody: any): string[] => {
  if (melody.format === "roll" && melody.roll) {
    const roll = melody.roll;
    return [
      "Made in: melody editor",
      `Bagpipe: ${roll.bagpipeType}`,
      `Key: ${NOTE_NAMES[roll.tonic ?? 9]}, ${roll.timeSignature}, ${roll.bpm} BPM`,
      `Length: ${roll.bars} bars, ${roll.notes?.length ?? 0} notes`,
    ];
  }
  const abc: string = melody.abc || "";
  const key = abcField(abc, "K");
  const meter = abcField(abc, "M");
  return ["Made in: ABC", [key && `Key: ${key}`, meter && `Meter: ${meter}`].filter(Boolean).join(", ")].filter(
    Boolean
  );
};

// Tells the owner in Telegram that a melody was sent for review.
// Never throws, so the submit request isn't held up or failed by it.
export const alertMelodySubmitted = async (ownerId: string, melody: any) => {
  try {
    const [owner, pendingCount] = await Promise.all([
      userApi.getUserById(ownerId).catch(() => null),
      UserMelodyModel.countDocuments({ reviewStatus: "pending" }).catch(() => undefined),
    ]);
    const who = owner ? `${owner.name || "Unnamed"}${owner.email ? ` (${owner.email})` : ""}` : `user ${ownerId}`;
    const lines = [
      "🎵 <b>Song approval request</b>",
      "",
      `<b>Melody:</b> ${escapeHtml(melody.title || "Untitled")}`,
      `<b>From:</b> ${escapeHtml(who)}`,
      ...melodyDetails(melody).map(escapeHtml),
      pendingCount !== undefined ? `Waiting for review: ${pendingCount}` : "",
    ].filter((line, i) => line !== "" || i === 1);
    if (MAIN_FRONTEND_URL) {
      lines.push(
        "",
        `<a href="${MAIN_FRONTEND_URL}/admin/melody/${melody.id}">Review this melody</a> · <a href="${MAIN_FRONTEND_URL}/admin/review">All requests</a>`
      );
    }
    await sendTelegramMessage(lines.join("\n"));
  } catch (error) {
    logger.info("Could not send the review alert:", error);
  }
};
