import { ISong } from "../../interfaces/song";
import setupMongooseConnection from "../connect";
import { SONG_LIST_PROJECTION, SongModel } from "../schemas/song";
import { cacheGet, cacheInvalidate, LONG_CACHE_TTL } from "../../utils/cache";

const getAllSongs = async () => {
  await setupMongooseConnection();

  // The notes of songs stored in the database are left out (only their format
  // stays): they are loaded one song at a time (getSongById), so the list stays small
  return cacheGet("songs:all", async () => {
    return await SongModel.find({}).select(SONG_LIST_PROJECTION);
  }, LONG_CACHE_TTL);
};

const getSongById = async (id: string) => {
  await setupMongooseConnection();

  return cacheGet(`songs:${id}`, async () => {
    return await SongModel.findById(id);
  }, LONG_CACHE_TTL);
};

const getSongShortNames = async () => {
  await setupMongooseConnection();

  return cacheGet("songs:shortnames", async () => {
    return await SongModel.find({}).select("_id name");
  }, LONG_CACHE_TTL);
};

const getTopByPlays = async (limit: number = 10) => {
  await setupMongooseConnection();

  return cacheGet(`songs:top:plays:${limit}`, async () => {
    return await SongModel.find({})
      .select(SONG_LIST_PROJECTION)
      .sort({ "stats.views": -1 })
      .limit(limit);
  });
};

const getTopRecent = async (limit: number = 10) => {
  await setupMongooseConnection();

  return cacheGet(`songs:top:recent:${limit}`, async () => {
    return await SongModel.find({})
      .select(SONG_LIST_PROJECTION)
      .sort({ createdAt: -1 })
      .limit(limit);
  });
};

const addSong = async (song: ISong) => {
  await setupMongooseConnection();

  const result = await SongModel.create(song);
  
  // Invalidate relevant caches
  await cacheInvalidate("songs:all");
  await cacheInvalidate("songs:top:*");
  await cacheInvalidate("songs:shortnames");

  return result;
};

const updateSong = async (id: string, song: ISong) => {
  await setupMongooseConnection();

  const result = await SongModel.updateOne({ _id: id }, song);
  
  // Invalidate relevant caches
  await cacheInvalidate(`songs:${id}`);
  await cacheInvalidate("songs:all");
  await cacheInvalidate("songs:top:*");

  return result;
};

export const songApi = {
  getAllSongs,
  getSongById,
  getSongShortNames,
  getTopByPlays,
  getTopRecent,
  addSong,
  updateSong
};
