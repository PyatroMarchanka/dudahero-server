import { SongTypes } from "../interfaces/song";
import { IMelodyInfo, IMelodyLink } from "../interfaces/userMelody";

export const MAX_ABOUT_LENGTH = 5_000;
export const MAX_LYRICS_LENGTH = 10_000;
const MAX_TRANSCRIBED_BY_LENGTH = 200;
const MAX_LINKS = 10;
const MAX_LINK_NAME_LENGTH = 200;
const MAX_URL_LENGTH = 1_000;
const LINK_TYPES: IMelodyLink["type"][] = ["Audio", "Video", "Other"];

// Control characters other than tab and line breaks, which have no place in plain text
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g;

const cleanText = (value: string) => value.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "").trim();

const readText = (value: unknown, max: number, label: string): string | undefined | { error: string } => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return { error: `${label} must be text` };
  const text = cleanText(value);
  if (text.length > max) return { error: `${label} is too long (max ${max} characters)` };
  return text || undefined;
};

// A link a user typed: only absolute http(s) URLs to a public host, without a
// login in them. Returns the normalized URL or null.
export const cleanUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  let text = value.trim();
  if (!text || text.length > MAX_URL_LENGTH || /\s/.test(text)) return null;
  // "youtube.com/watch?v=..." typed without a scheme
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch (error) {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  // A real public site: has a dot, isn't an IP address or localhost
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[") || host.endsWith(".local")) {
    return null;
  }
  const href = url.toString();
  return href.length > MAX_URL_LENGTH ? null : href;
};

const linkType = (value: unknown): IMelodyLink["type"] =>
  LINK_TYPES.find((type) => typeof value === "string" && type.toLowerCase() === value.toLowerCase()) || "Other";

export const validateLinks = (value: unknown): IMelodyLink[] | string => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return "Invalid links";
  if (value.length > MAX_LINKS) return `Too many links (max ${MAX_LINKS})`;
  const links: IMelodyLink[] = [];
  for (const link of value) {
    if (!link || typeof link !== "object") return "Invalid links";
    // An empty row the form left behind
    if ((typeof link.url !== "string" || !link.url.trim()) && !(typeof link.name === "string" && link.name.trim())) {
      continue;
    }
    const url = cleanUrl(link.url);
    if (!url) return `Not a valid web link: ${String(link.url ?? "").slice(0, 100)}`;
    const name = readText(link.name, MAX_LINK_NAME_LENGTH, "Link name");
    if (typeof name === "object") return name.error;
    links.push({ type: linkType(link.type), name: name || new URL(url).hostname.replace(/^www\./, ""), url });
  }
  return links;
};

// The owner's (or an admin's) description of a melody: a clean copy with only
// the known fields, or what is wrong with it. Everything is stored as plain
// text; the pages that show it escape it.
export const validateMelodyInfo = (body: any): IMelodyInfo | string => {
  if (body === undefined || body === null) return {};
  if (typeof body !== "object" || Array.isArray(body)) return "Invalid melody details";

  const about = readText(body.about, MAX_ABOUT_LENGTH, "Description");
  if (typeof about === "object") return about.error;
  const lyrics = readText(body.lyrics, MAX_LYRICS_LENGTH, "Lyrics");
  if (typeof lyrics === "object") return lyrics.error;
  const transcribedBy = readText(body.transcribedBy, MAX_TRANSCRIBED_BY_LENGTH, "Transcribed by");
  if (typeof transcribedBy === "object") return transcribedBy.error;
  const type =
    body.type === undefined || body.type === null || body.type === ""
      ? undefined
      : Object.values(SongTypes).includes(body.type)
        ? (body.type as string)
        : null;
  if (type === null) return "Unknown song type";
  const links = validateLinks(body.links);
  if (typeof links === "string") return links;

  return {
    ...(about && { about }),
    ...(lyrics && { lyrics }),
    ...(type && { type }),
    ...(transcribedBy && { transcribedBy }),
    ...(links.length && { links }),
  };
};
