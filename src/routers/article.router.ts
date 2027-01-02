import { Article } from "../mongo/schemas/article";
import { Router } from "express";
import { ObjectId } from "mongodb";
import { Article as ArticleType, ArticlePreview } from "../interfaces/articles";
import { adminJwtAuth, getAuthUserId } from "../middleware/jwtAuth";
import { articlesApi } from "../mongo/api/articles";
import { cacheInvalidate } from "../utils/cache";

const router = Router();

// Create a new blog post
router.post("/", async (req, res) => {
  try {
    // Only admins write articles
    try {
      await adminJwtAuth(req);
    } catch {
      return res.status(403).json({ error: "Forbidden" });
    }
    const { _id, ...fields } = req.body || {};
    const article = new Article({ ...fields, author: fields.author || getAuthUserId(req) });
    const savedArticle = await article.save();

    // Invalidate article caches
    await cacheInvalidate("articles:previews:*");
    await cacheInvalidate("articles:full:*");

    res.status(201).json(savedArticle);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

// Get all articles (preview)
router.get("/", async (req, res) => {
  try {
    const language = (req.query.language as string) || "be"; // Default to Belarusian
    const categoryId = req.query.categoryId as string | undefined;

    const previews = await articlesApi.getArticlePreviewsByFilter(language, categoryId);
    res.json(previews);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

// Get all articles (full)
router.get("/full", async (req, res) => {
  try {
    const language = (req.query.language as string) || "be"; // Default to Belarusian
    const categoryId = req.query.categoryId as string | undefined;

    const articles = await articlesApi.getFullArticlesByFilter(language, categoryId);
    res.json(articles);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

// Get a single blog post by slug
router.get("/:slug", async (req, res) => {
  try {
    const post = await articlesApi.getArticleBySlug(req.params.slug);

    if (!post) {
      return res.status(404).json({ error: "Blog post not found" });
    }
    res.json(post);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

//Get posts by author
router.get("/author/:author", async (req, res) => {
  // An invalid id used to throw outside any try/catch and crash the process
  if (!ObjectId.isValid(req.params.author)) {
    return res.status(400).json({ error: "Invalid author id" });
  }
  try {
    const posts = await Article.find({ author: new ObjectId(req.params.author) });
    res.json(posts);
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

// Update a blog post
router.put("/:id", async (req, res) => {
  try {
    try {
      await adminJwtAuth(req);
    } catch {
      return res.status(403).json({ error: "Forbidden" });
    }
    // Plain fields only: no _id and no update operators from the body
    const { _id, ...body } = req.body || {};
    const fields = Object.fromEntries(Object.entries(body).filter(([key]) => !key.startsWith("$")));
    const updatedPost = await Article.findByIdAndUpdate(
      req.params.id,
      { $set: { ...fields, updatedAt: new Date().toISOString() } },
      { new: true, runValidators: true },
    );
    if (!updatedPost) {
      return res.status(404).json({ error: "Blog post not found" });
    }

    // Invalidate article preview and slug caches
    await cacheInvalidate("articles:previews:*");
    await cacheInvalidate("articles:full:*");
    await cacheInvalidate("articles:slug:*");

    res.json(updatedPost);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
  }
});

// Delete a blog post
router.delete("/:id", async (req, res) => {
  try {
    try {
      await adminJwtAuth(req);
    } catch {
      return res.status(403).json({ error: "Forbidden" });
    }
    const deletedPost = await Article.findByIdAndDelete(req.params.id);
    if (!deletedPost) {
      return res.status(404).json({ error: "Blog post not found" });
    }

    // Invalidate article preview and slug caches
    await cacheInvalidate("articles:previews:*");
    await cacheInvalidate("articles:full:*");
    await cacheInvalidate("articles:slug:*");

    res.json({ message: "Blog post deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: (error as Error).message });
  }
});

export default router;
