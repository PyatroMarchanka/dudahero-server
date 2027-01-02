import { ArticlePreview, Article as ArticleType } from "../../interfaces/articles";
import { Categories } from "../../interfaces/categories";
import { Languages } from "../../interfaces/common";
import setupMongooseConnection from "../connect";
import { Article } from "../schemas/article";
import { cacheGet, cacheInvalidate } from "../../utils/cache";

// Cache keys are built from query values: keep them to the known languages and ids
const safeLanguage = (language?: string): string =>
  Object.values(Languages).includes(language as Languages) ? (language as string) : Languages.Belarusian;
const safeId = (id?: string): string | undefined => (id && /^[a-f0-9]{24}$/i.test(id) ? id : undefined);

const getAllArticlesPreviews = async (): Promise<ArticlePreview[]> => {
  await setupMongooseConnection();

  return cacheGet("articles:previews:all", async () => {
    const articles = await Article.find<ArticleType>({}).select(
      `_id slug featuredImage translations.be.title category translations.be.tags translations.be.excerpt publishedAt`,
    );
    return articles.map((article) => {
      const { slug, category, featuredImage, _id } = article;

      return {
        _id,
        slug,
        category,
        featuredImage,
        title: article.translations[Languages.Belarusian].title,
      };
    });
  });
};

const getArticlePreviewsByFilter = async (
  language: string = Languages.Belarusian,
  categoryId?: string,
): Promise<ArticlePreview[]> => {
  await setupMongooseConnection();
  language = safeLanguage(language);
  categoryId = safeId(categoryId);

  const cacheKey = categoryId
    ? `articles:previews:${language}:${categoryId}`
    : `articles:previews:${language}`;

  return cacheGet(cacheKey, async () => {
    const query: any = {};
    if (categoryId) {
      query.categoryId = categoryId;
    }

    const posts = await Article.find<ArticleType>(query).populate({
      path: "author",
      model: "users",
      select: "name picture",
    });

    return posts.map((post) => {
      const defaultTranslation = post.translations[language as string];

      return {
        _id: post._id.toString(),
        slug: post.slug,
        category: post.category,
        title: defaultTranslation?.title || "",
        excerpt: defaultTranslation?.excerpt || "",
        author: post.author,
        createdAt: (post as any).createdAt,
        publishedAt: post.publishedAt,
        tags: defaultTranslation?.tags || [],
        featuredImage: post.featuredImage,
        availableLanguages: Object.keys(post.translations),
      } as ArticlePreview;
    });
  });
};

const getFullArticlesByFilter = async (
  language: string = Languages.Belarusian,
  categoryId?: string,
): Promise<ArticleType[]> => {
  await setupMongooseConnection();
  language = safeLanguage(language);
  categoryId = safeId(categoryId);

  const filter = categoryId ? { category: categoryId } : {};
  return cacheGet(`articles:full:${language}:${categoryId || "all"}`, async () => {
    return await Article.find<ArticleType>(filter);
  });
};

const getArticleBySlug = async (slug: string): Promise<ArticleType | null> => {
  await setupMongooseConnection();

  return cacheGet(`articles:slug:${slug}`, async () => {
    return await Article.findOne<ArticleType>({ slug });
  });
};

const addArticle = async (article: any) => {
  await setupMongooseConnection();

  const result = await Article.create(article);

  // Invalidate all article preview caches
  await cacheInvalidate("articles:previews:*");
  await cacheInvalidate("articles:full:*");

  return result;
};

const updateArticle = async (id: string, article: any) => {
  await setupMongooseConnection();

  const result = await Article.updateOne({ _id: id }, article);

  // Invalidate all article caches
  await cacheInvalidate("articles:previews:*");
  await cacheInvalidate("articles:full:*");
  await cacheInvalidate("articles:slug:*");

  return result;
};

const deleteArticle = async (id: string) => {
  await setupMongooseConnection();

  const result = await Article.deleteOne({ _id: id });

  // Invalidate all article caches
  await cacheInvalidate("articles:previews:*");
  await cacheInvalidate("articles:full:*");
  await cacheInvalidate("articles:slug:*");

  return result;
};

export const articlesApi = {
  getAllArticlesPreviews,
  getArticlePreviewsByFilter,
  getArticleBySlug,
  getFullArticlesByFilter,
  addArticle,
  updateArticle,
  deleteArticle,
};
