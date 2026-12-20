import mongoose from "mongoose";
import { ALL_BAGPIPES, BasicVersions, MAIN_VERSION } from "../interfaces/song";
import { SongModel } from "../mongo/schemas/song";

// Which version of a song plays on which bagpipe.
//
// - The song's own notes (the "main" version) are for `mainBagpipes`.
// - Every other version is for its own `bagpipesToPlay`.
// - On each bagpipe at most one version is basic (`basicVersions`, bagpipe -> "main" or a
//   version id): it opens by default there. Other versions for that bagpipe are additional.
// - `bagpipesToPlay` on the song = every bagpipe that has a version. The catalog reads it.
//
// Songs saved before this have none of the new fields: their main notes are for
// `bagpipesToPlay`, every version is for the same bagpipes, and the main notes are basic.

const isBagpipe = (value: unknown): value is string => typeof value === "string" && ALL_BAGPIPES.includes(value);

const uniqueBagpipes = (list: unknown): string[] =>
  Array.isArray(list) ? list.filter(isBagpipe).filter((value, index, all) => all.indexOf(value) === index) : [];

export const mainBagpipesOf = (song: any): string[] =>
  uniqueBagpipes(Array.isArray(song?.mainBagpipes) ? song.mainBagpipes : song?.bagpipesToPlay);

export const versionBagpipesOf = (song: any, version: any): string[] =>
  Array.isArray(version?.bagpipesToPlay) ? uniqueBagpipes(version.bagpipesToPlay) : mainBagpipesOf(song);

export interface SongBagpipes {
  mainBagpipes: string[];
  // version id -> its bagpipes
  versions: Record<string, string[]>;
  basicVersions: BasicVersions;
  bagpipesToPlay: string[];
}

// The bagpipes of every version and the basic version of every bagpipe, with the gaps
// filled: a bagpipe whose basic version is missing or no longer for it gets the main
// notes if they are for it, else the oldest version for it.
export const resolveBagpipes = (song: any, wanted?: Partial<SongBagpipes>): SongBagpipes => {
  const mainBagpipes = wanted?.mainBagpipes ? uniqueBagpipes(wanted.mainBagpipes) : mainBagpipesOf(song);
  const versionList: any[] = song?.versions || [];
  const versions: Record<string, string[]> = {};
  for (const version of versionList) {
    const id = String(version._id);
    versions[id] = wanted?.versions?.[id] ? uniqueBagpipes(wanted.versions[id]) : versionBagpipesOf(song, version);
  }

  const bagpipesToPlay = [...mainBagpipes];
  for (const id of Object.keys(versions)) {
    for (const bagpipe of versions[id]) if (!bagpipesToPlay.includes(bagpipe)) bagpipesToPlay.push(bagpipe);
  }

  const stored: BasicVersions = { ...(song?.basicVersions || {}), ...(wanted?.basicVersions || {}) };
  const fits = (choice: string | undefined, bagpipe: string) =>
    choice === MAIN_VERSION ? mainBagpipes.includes(bagpipe) : !!choice && !!versions[choice]?.includes(bagpipe);
  const basicVersions: BasicVersions = {};
  for (const bagpipe of bagpipesToPlay) {
    const choice = stored[bagpipe];
    if (fits(choice, bagpipe)) basicVersions[bagpipe] = choice;
    else if (mainBagpipes.includes(bagpipe)) basicVersions[bagpipe] = MAIN_VERSION;
    else basicVersions[bagpipe] = Object.keys(versions).find((id) => versions[id].includes(bagpipe)) as string;
  }

  return { mainBagpipes, versions, basicVersions, bagpipesToPlay };
};

// Checks what an admin sent from the Bagpipes & versions dialog
export const validateBagpipesInput = (song: any, body: any): Partial<SongBagpipes> | string => {
  const { mainBagpipes, versions, basicVersions } = body || {};
  const result: Partial<SongBagpipes> = {};
  const isList = (list: unknown) => Array.isArray(list) && list.length <= ALL_BAGPIPES.length && list.every(isBagpipe);
  if (mainBagpipes !== undefined) {
    if (!isList(mainBagpipes)) return "Unknown bagpipe in the main version";
    result.mainBagpipes = mainBagpipes;
  }
  const ids = new Set((song.versions || []).map((version: any) => String(version._id)));
  if (versions !== undefined) {
    if (!versions || typeof versions !== "object" || Array.isArray(versions)) return "Invalid versions";
    result.versions = {};
    for (const [id, list] of Object.entries(versions)) {
      if (!ids.has(id)) return "Version not found";
      if (!isList(list)) return "Unknown bagpipe in a version";
      result.versions[id] = list as string[];
    }
  }
  if (basicVersions !== undefined) {
    if (!basicVersions || typeof basicVersions !== "object" || Array.isArray(basicVersions)) {
      return "Invalid basic versions";
    }
    result.basicVersions = {};
    for (const [bagpipe, choice] of Object.entries(basicVersions)) {
      if (!isBagpipe(bagpipe)) return "Unknown bagpipe";
      if (choice !== MAIN_VERSION && !(typeof choice === "string" && ids.has(choice))) return "Version not found";
      result.basicVersions[bagpipe] = choice as string;
    }
    // A basic version that isn't for its bagpipe would be replaced silently; say so instead
    const resolved = resolveBagpipes(song, result);
    for (const [bagpipe, choice] of Object.entries(result.basicVersions)) {
      if (resolved.basicVersions[bagpipe] !== choice) {
        return `The basic version for ${bagpipe} must be one of the versions for that bagpipe`;
      }
    }
  }
  return result;
};

// Stores the resolved bagpipes of a song, after any change to its versions or bagpipes
export const saveSongBagpipes = async (songId: unknown, wanted?: Partial<SongBagpipes>) => {
  const id = String(songId);
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const song: any = await SongModel.findById(id).lean();
  if (!song) return null;
  const resolved = resolveBagpipes(song, wanted);
  const $set: Record<string, unknown> = {
    mainBagpipes: resolved.mainBagpipes,
    basicVersions: resolved.basicVersions,
    bagpipesToPlay: resolved.bagpipesToPlay,
  };
  (song.versions || []).forEach((version: any, index: number) => {
    $set[`versions.${index}.bagpipesToPlay`] = resolved.versions[String(version._id)];
  });
  return SongModel.findByIdAndUpdate(id, { $set }, { new: true });
};
