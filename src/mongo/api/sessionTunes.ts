import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import setupMongooseConnection from "../connect";
import { SongModel } from "../schemas/song";
import { saveSongBagpipes } from "../../utils/songBagpipes";
import { cacheInvalidate } from "../../utils/cache";
import { logger } from "../../utils/logger";

// The Irish session tunes (seeds/sessionTunes.json): melodies transcribed from session
// tune books into MIDI. The files are in the frontend, public/midi/irish/session/.
// Each tune is written for the tin whistle (mainBagpipes starts with "tw"); a tune that
// also fits a bagpipe in another key has a "For bagpipes" version with its own file.
export interface SessionTuneVersionSeed {
  label: string;
  pathName: string;
  bagpipesToPlay: string[];
  timeSignature: string;
  originalTempo: number;
}

export interface SessionTuneSeed {
  name: string;
  type: string;
  labels: string[];
  timeSignature: string;
  originalTempo: number;
  pathName: string;
  mainBagpipes: string[];
  about: string;
  links: { type: string; name: string; url: string }[];
  // Names of a catalog song that already is this tune: the tune is added to it as versions
  matchNames?: string[];
  versions?: SessionTuneVersionSeed[];
}

const seedFile = path.join(__dirname, "../seeds/sessionTunes.json");

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const madeForOneBagpipe = /-[a-z]{2,3}(\||\$|\.mid$)/;

const songIdFor = (entry: SessionTuneSeed) => `${entry.type}_${entry.name.split(" ").join("-")}`;

// Adds the tunes that are not in the catalog yet, on every startup. A tune counts as in
// the catalog when a song or a version has its file, so it is added once and later edits
// in the admin (or deleting a version) are left alone.
const seedSessionTunes = async () => {
  const tunes: SessionTuneSeed[] = JSON.parse(fs.readFileSync(seedFile, "utf8"));
  await setupMongooseConnection();

  let added = 0;
  let asVersions = 0;
  for (const entry of tunes) {
    const pathNames = [entry.pathName, ...(entry.versions || []).map((version) => version.pathName)];
    const known = await SongModel.exists({
      $or: [{ pathName: { $in: pathNames } }, { "versions.pathName": { $in: pathNames } }],
    });
    if (known) continue;

    const now = new Date();
    const versions = (entry.versions || []).map((version) => ({
      ...version,
      _id: new mongoose.Types.ObjectId(),
      source: "file",
      createdAt: now,
      updatedAt: now,
    }));

    // Already in the catalog under its own name: the tune's notes become versions of that song
    const matches = entry.matchNames?.length
      ? await SongModel.find({
          type: entry.type,
          name: { $in: entry.matchNames.map((name) => new RegExp(`^${escapeRegex(name)}$`, "i")) },
        }).lean<{ _id: unknown; pathName: string }[]>()
      : [];
    // A song with plain notes before one made for a single bagpipe ("Name-bd$dance$.mid")
    const existing = matches.find((song) => !madeForOneBagpipe.test(song.pathName)) || matches[0];
    if (existing) {
      const tuneVersion = {
        _id: new mongoose.Types.ObjectId(),
        label: "Session tune book",
        pathName: entry.pathName,
        source: "file",
        bagpipesToPlay: entry.mainBagpipes,
        timeSignature: entry.timeSignature,
        originalTempo: entry.originalTempo,
        links: entry.links,
        createdAt: now,
        updatedAt: now,
      };
      await SongModel.updateOne(
        { _id: existing._id },
        { $push: { versions: { $each: [tuneVersion, ...versions] } }, $set: { updatedAt: now } }
      );
      await saveSongBagpipes(existing._id);
      asVersions++;
      continue;
    }

    let id = songIdFor(entry);
    if (await SongModel.exists({ id })) id = `${id}-session`;
    const song = await SongModel.create({
      name: entry.name,
      type: entry.type,
      labels: entry.labels,
      timeSignature: entry.timeSignature,
      originalTempo: entry.originalTempo,
      pathName: entry.pathName,
      id,
      about: entry.about,
      links: entry.links,
      mainBagpipes: entry.mainBagpipes,
      bagpipesToPlay: entry.mainBagpipes,
      source: "file",
      stats: { views: 0 },
      ...(versions.length && { versions }),
      createdAt: now,
      updatedAt: now,
    });
    // Fills bagpipesToPlay and the basic version of every bagpipe
    await saveSongBagpipes(song._id);
    added++;
  }

  if (added || asVersions) {
    await cacheInvalidate("songs:*");
  }
  logger.info(`Seeded session tunes: ${added} songs added, ${asVersions} added as versions of catalog songs`);
};

export const sessionTunesApi = { seedSessionTunes };
