import express from "express";
import { SongModel } from "../mongo/schemas/song";
import setupMongooseConnection from "../mongo/connect";
import mongoose from "mongoose";
import { songApi } from "../mongo/api/songs";
import { cacheInvalidate } from "../utils/cache";

export const songRouter = express.Router();

// Setup mongoose connection
setupMongooseConnection();

// Get all songs
songRouter.get("/", async (req, res) => {
  try {
    const songs = await songApi.getAllSongs();
    res.status(200).send(songs);
  } catch (error) {
    res.status(500).send(error);
  }
});

// Get a song by ID
songRouter.get("/:id", async (req, res) => {
  try {
    const song = await songApi.getSongById(req.params.id);
    if (!song) {
      return res
        .status(404)
        .send({ error: `Song not found: id =  ${req.params.id}` });
    }
    res.status(200).send(song);
  } catch (error) {
    res.status(500).send(error);
  }
});



// Find songs by substring in song name
songRouter.get("/search/:substring", async (req, res) => {
  try {
    // Searched as literal text: a raw pattern could be a catastrophic regex
    const substring = req.params.substring.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const songs = await SongModel.find({
      name: { $regex: substring, $options: "i" },
    }).maxTimeMS(2000);
    res.status(200).send(songs);
  } catch (error) {
    res.status(500).send(error);
  }
});

// Get all song names and URLs
songRouter.get("/short/names", async (req, res) => {
  try {
    const songs = await songApi.getSongShortNames();
    res.status(200).send(songs);
  } catch (error) {
    res.status(500).send(error);
  }
});

songRouter.put("/plays/:id", async (req, res) => {
  try {
    const song = await SongModel.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(req.params.id) },
      { $inc: { "stats.views": 1 } },
      { new: true, runValidators: true }
    );

    if (!song) {
      return res
        .status(404)
        .send({ error: `Song not found: id =  ${req.params.id}` });
    }

    // Invalidate top plays cache only
    await cacheInvalidate("songs:top:plays:*");
    await cacheInvalidate(`songs:${req.params.id}`);

    res.status(200).send(song);
  } catch (error) {
    console.log(error);
    res.status(400).send(error);
  }
});

// Get top 10 songs by views
songRouter.get("/top/plays", async (req, res) => {
  try {
    const query = req.query;
    const limit = Math.min(Math.max(parseInt(query.limit as string) || 10, 1), 50);
    const topSongs = await songApi.getTopByPlays(limit);
    
    res.status(200).send(topSongs);
  } catch (error) {
    console.error("Error fetching top songs:", error);
    res.status(500).send(error);
  }
});

// Get recently added songs
songRouter.get("/top/recent", async (req, res) => {
  try {
    const query = req.query;
    const limit = Math.min(Math.max(parseInt(query.limit as string) || 10, 1), 50);
    
    const recentSongs = await songApi.getTopRecent(limit);
    
    res.status(200).send(recentSongs);
  } catch (error) {
    console.error("Error fetching recent songs:", error);
    res.status(500).send(error);
  }
});

songRouter.put("/test/test", async (req, res) => {
  // for tests only
});
