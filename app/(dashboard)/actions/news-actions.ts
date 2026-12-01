"use server";

import { db } from "@/lib/db/drizzle";
import {
  newsPosts,
  newsComments,
  newsPostLikes,
  admins,
  users,
} from "@/lib/db/schema";
import { eq, and, desc, sql, or, ilike } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

// Note: This uses admin authentication instead of regular user auth
// You'll need to import and use admin auth when available
async function getAdminSession() {
  // TODO: Replace with actual admin session check
  const { auth } = await import("@/auth");
  const session = await auth();
  return session;
}

async function getCurrentAdmin() {
  const session = await getAdminSession();
  if (!session?.user?.id) {
    throw new Error("Not authenticated");
  }

  // Verify user is an admin
  const [admin] = await db
    .select()
    .from(admins)
    .where(eq(admins.email, session.user.email || ""))
    .limit(1);

  if (!admin) {
    throw new Error("Not authorized - Admin access required");
  }

  return admin;
}

// Validation schemas
const createNewsSchema = z.object({
  title: z.string().min(1, "Title is required").max(500, "Title is too long"),
  slug: z
    .string()
    .min(1, "Slug is required")
    .max(550, "Slug is too long")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase with hyphens"),
  description: z.string().optional(),
  content: z.string().min(1, "Content is required"),
  featuredImage: z.string().url().optional(),
  featuredImageKey: z.string().optional(),
  categories: z.array(z.string()).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
});

const updateNewsSchema = createNewsSchema.extend({
  id: z.string().min(1, "Post ID is required"),
});

const createCommentSchema = z.object({
  postId: z.string().min(1, "Post ID is required"),
  commentText: z
    .string()
    .min(1, "Comment cannot be empty")
    .max(2000, "Comment is too long"),
  userName: z.string().optional(), // For non-logged-in users
});

export type CreateNewsData = z.infer<typeof createNewsSchema>;
export type UpdateNewsData = z.infer<typeof updateNewsSchema>;
export type CreateNewsCommentData = z.infer<typeof createCommentSchema>;

// Generate slug from title
function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .substring(0, 550);
}

/**
 * Create a new news post (Admin only)
 */
export async function createNewsPostAction(data: CreateNewsData) {
  try {
    const admin = await getCurrentAdmin();

    // Validate data
    const validatedData = createNewsSchema.parse(data);

    // Check if slug already exists
    const existingPost = await db
      .select()
      .from(newsPosts)
      .where(eq(newsPosts.slug, validatedData.slug))
      .limit(1);

    if (existingPost.length > 0) {
      return {
        success: false,
        message:
          "A news post with this slug already exists. Please use a different title or slug.",
      };
    }

    // Create the post
    const [newPost] = await db
      .insert(newsPosts)
      .values({
        title: validatedData.title,
        slug: validatedData.slug,
        description: validatedData.description ?? null,
        content: validatedData.content,
        featuredImage: validatedData.featuredImage ?? null,
        featuredImageKey: validatedData.featuredImageKey ?? null,
        categories: validatedData.categories
          ? JSON.stringify(validatedData.categories)
          : null,
        status: validatedData.status ?? "published",
        authorId: admin.id,
        publishedAt:
          validatedData.status === "published" || !validatedData.status
            ? new Date()
            : null,
      })
      .returning();

    revalidatePath("/news");
    revalidatePath("/admin/dashboard/news");

    return {
      success: true,
      message: "News post created successfully",
      data: {
        ...newPost,
        categories: newPost.categories ? JSON.parse(newPost.categories) : [],
      },
    };
  } catch (error) {
    console.error("Error creating news post:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    if (error instanceof Error) {
      return { success: false, message: error.message };
    }

    return {
      success: false,
      message: "Failed to create news post",
    };
  }
}

/**
 * Update a news post (Admin only - must be author)
 */
export async function updateNewsPostAction(data: UpdateNewsData) {
  try {
    const admin = await getCurrentAdmin();

    // Validate data
    const validatedData = updateNewsSchema.parse(data);

    // Verify admin owns the post
    const [existingPost] = await db
      .select()
      .from(newsPosts)
      .where(
        and(
          eq(newsPosts.id, validatedData.id),
          eq(newsPosts.authorId, admin.id),
        ),
      )
      .limit(1);

    if (!existingPost) {
      return { success: false, message: "Post not found or unauthorized" };
    }

    // Check if slug is being changed and if it already exists
    if (validatedData.slug !== existingPost.slug) {
      const slugExists = await db
        .select()
        .from(newsPosts)
        .where(eq(newsPosts.slug, validatedData.slug))
        .limit(1);

      if (slugExists.length > 0) {
        return {
          success: false,
          message: "A post with this slug already exists",
        };
      }
    }

    // Prepare update data
    const updateData: any = {
      title: validatedData.title,
      slug: validatedData.slug,
      description: validatedData.description ?? null,
      content: validatedData.content,
      featuredImage: validatedData.featuredImage ?? null,
      featuredImageKey: validatedData.featuredImageKey ?? null,
      categories: validatedData.categories
        ? JSON.stringify(validatedData.categories)
        : null,
      status: validatedData.status ?? existingPost.status,
      updatedAt: new Date(),
    };

    // If status is being changed to published and post wasn't published before
    if (
      updateData.status === "published" &&
      existingPost.status !== "published" &&
      !existingPost.publishedAt
    ) {
      updateData.publishedAt = new Date();
    }

    // Update the post
    const [updatedPost] = await db
      .update(newsPosts)
      .set(updateData)
      .where(eq(newsPosts.id, validatedData.id))
      .returning();

    revalidatePath("/news");
    revalidatePath("/admin/dashboard/news");
    revalidatePath(`/news/${validatedData.id}`);

    return {
      success: true,
      message: "News post updated successfully",
      data: {
        ...updatedPost,
        categories: updatedPost.categories
          ? JSON.parse(updatedPost.categories)
          : [],
      },
    };
  } catch (error) {
    console.error("Error updating news post:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    if (error instanceof Error) {
      return { success: false, message: error.message };
    }

    return {
      success: false,
      message: "Failed to update news post",
    };
  }
}

/**
 * Delete a news post (Admin only - must be author or Super Admin)
 */
export async function deleteNewsPostAction(postId: string) {
  try {
    const admin = await getCurrentAdmin();

    // Verify admin owns the post or is Super Admin
    const [existingPost] = await db
      .select()
      .from(newsPosts)
      .where(eq(newsPosts.id, postId))
      .limit(1);

    if (!existingPost) {
      return { success: false, message: "Post not found" };
    }

    // Check if user is the author or Super Admin
    if (existingPost.authorId !== admin.id && admin.role !== "Super Admin") {
      return { success: false, message: "Unauthorized to delete this post" };
    }

    // Delete the post (cascade will handle comments and likes)
    await db.delete(newsPosts).where(eq(newsPosts.id, postId));

    revalidatePath("/news");
    revalidatePath("/admin/dashboard/news");

    return {
      success: true,
      message: "News post deleted successfully",
    };
  } catch (error) {
    console.error("Error deleting news post:", error);

    if (error instanceof Error) {
      return { success: false, message: error.message };
    }

    return {
      success: false,
      message: "Failed to delete news post",
    };
  }
}

/**
 * Get news posts with pagination and filtering
 */
export async function getNewsPostsAction(params?: {
  page?: number;
  limit?: number;
  authorId?: string;
  status?: "draft" | "published" | "archived";
  categories?: string[];
}) {
  try {
    const page = params?.page || 1;
    const limit = params?.limit || 6;
    const offset = (page - 1) * limit;

    // Build where conditions
    const conditions = [];

    if (params?.authorId) {
      conditions.push(eq(newsPosts.authorId, params.authorId));
    }

    if (params?.status) {
      conditions.push(eq(newsPosts.status, params.status));
    } else {
      // By default, only show published posts
      conditions.push(eq(newsPosts.status, "published"));
    }

    // Query posts with author info
    const posts = await db
      .select({
        id: newsPosts.id,
        title: newsPosts.title,
        slug: newsPosts.slug,
        description: newsPosts.description,
        featuredImage: newsPosts.featuredImage,
        featuredImageKey: newsPosts.featuredImageKey,
        categories: newsPosts.categories,
        status: newsPosts.status,
        authorId: newsPosts.authorId,
        viewCount: newsPosts.viewCount,
        likeCount: newsPosts.likeCount,
        commentCount: newsPosts.commentCount,
        publishedAt: newsPosts.publishedAt,
        createdAt: newsPosts.createdAt,
        updatedAt: newsPosts.updatedAt,
        author: {
          id: admins.id,
          firstName: admins.firstName,
          lastName: admins.lastName,
          email: admins.email,
        },
      })
      .from(newsPosts)
      .leftJoin(admins, eq(newsPosts.authorId, admins.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(newsPosts.publishedAt), desc(newsPosts.createdAt))
      .limit(limit)
      .offset(offset);

    // Get total count for pagination
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(newsPosts)
      .where(conditions.length > 0 ? and(...conditions) : undefined);

    // Parse categories
    const postsWithParsedCategories = posts.map((post) => ({
      ...post,
      categories: post.categories ? JSON.parse(post.categories) : [],
    }));

    return {
      success: true,
      data: {
        posts: postsWithParsedCategories,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      },
    };
  } catch (error) {
    console.error("Error fetching news posts:", error);
    return {
      success: false,
      message: "Failed to fetch news posts",
    };
  }
}

export const getNewsApi = async (pageToken?: string) => {
  const query = "human resources nigeria";
  const apiKey = process.env.NEWSDATA_API_KEY;

  if (!apiKey) {
    // Don't throw: this runs during static generation / revalidation, and a
    // missing key should degrade to an empty list instead of failing the build.
    console.error("Missing NEWSData API key.");
    return {
      status: "error" as const,
      message: "Missing NEWSData API key.",
      articles: [],
      raw: { nextPage: null, totalResults: 0 },
    };
  }

  const url = new URL("https://newsdata.io/api/1/latest");

  url.searchParams.append("apikey", apiKey);
  url.searchParams.append("q", query);
  if (pageToken) {
    url.searchParams.append("page", pageToken);
  }

  try {
    // Cache the upstream response so repeat page views don't hit the API.
    const response = await fetch(url.toString(), {
      next: { revalidate: 600 },
    });

    if (!response.ok) {
      throw new Error(
        `News API error: ${response.status} ${response.statusText}`,
      );
    }

    const data = await response.json();

    return {
      status: "success",
      total: data.totalResults || 0,
      articles: data.results || [],
      raw: data, // keep raw response in case you need fields like nextPage later
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";

    console.error("Error fetching news:", message);

    return {
      status: "error",
      message,
      articles: [],
      raw: { nextPage: null, totalResults: 0 },
    };
  }
};
export interface YoutubeVideoResponse {
  items: any[];
  pageInfo: {
    totalResults: number;
    resultsPerPage: number;
  };
}

interface Video {
  id: string;
  title: string;
  description: string | null;
  thumbnailImage: string;
  duration: string;
  videoUrl: string;
}

// Fallback dummy videos
const FALLBACK_VIDEOS: Video[] = [
  {
    id: "dummy-1",
    title: "Welcome to Kracada TV - Getting Started",
    description:
      "Learn how to make the most of your Kracada TV experience. This introductory video covers all the basics you need to know.",
    thumbnailImage:
      "https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=800&h=450&fit=crop",
    duration: "10:25",
    videoUrl: "#",
  },
  {
    id: "dummy-2",
    title: "Personal Development Strategies for Success",
    description:
      "Discover proven strategies to accelerate your personal growth and achieve your goals faster.",
    thumbnailImage:
      "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=800&h=450&fit=crop",
    duration: "15:42",
    videoUrl: "#",
  },
  {
    id: "dummy-3",
    title: "Content Creation Masterclass",
    description:
      "Master the art of creating engaging content that resonates with your audience and drives results.",
    thumbnailImage:
      "https://images.unsplash.com/photo-1551434678-e076c223a692?w=800&h=450&fit=crop",
    duration: "22:18",
    videoUrl: "#",
  },
  {
    id: "dummy-4",
    title: "Building Your Online Presence",
    description:
      "Step-by-step guide to establishing a strong online presence and growing your digital brand.",
    thumbnailImage:
      "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&h=450&fit=crop",
    duration: "18:33",
    videoUrl: "#",
  },
  {
    id: "dummy-5",
    title: "Time Management for Creators",
    description:
      "Learn effective time management techniques specifically designed for content creators and entrepreneurs.",
    thumbnailImage:
      "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=800&h=450&fit=crop",
    duration: "12:56",
    videoUrl: "#",
  },
  {
    id: "dummy-6",
    title: "Monetization Strategies Explained",
    description:
      "Explore various monetization strategies and find the best approach for your content and audience.",
    thumbnailImage:
      "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?w=800&h=450&fit=crop",
    duration: "25:10",
    videoUrl: "#",
  },
];

export async function getChannelVideos(pageToken?: string) {
  const apiKey = process.env.NEXT_PUBLIC_YOUTUBE_API_KEY;

  // If no API key, return fallback videos
  if (!apiKey) {
    console.warn("YouTube API key not configured. Using fallback videos.");
    return {
      items: FALLBACK_VIDEOS.map((video) => ({
        ...video,
        type: "kracada_tv",
        categories: JSON.stringify([
          "Personal Development",
          "Content Strategy",
        ]),
        author: "Kracada TV",
        status: "published",
        viewCount: 0,
        likeCount: 0,
        createdBy: "system",
        publishedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
      nextPageToken: null,
      prevPageToken: null,
      totalResults: FALLBACK_VIDEOS.length,
    };
  }

  const params = new URLSearchParams({
    key: apiKey,
    channelId: "UCSLhEyzZTLUsFtm0g4_ZpLg",
    part: "snippet,id",
    maxResults: "20",
    order: "date",
  });

  if (pageToken) {
    params.append("pageToken", pageToken);
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
      {
        next: { revalidate: 600 },
      },
    );

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      console.error("YouTube API Error:", {
        status: res.status,
        statusText: res.statusText,
        error: errorData,
      });

      // Return fallback videos on API error
      console.warn("YouTube API failed. Using fallback videos.");
      return {
        items: FALLBACK_VIDEOS.map((video) => ({
          ...video,
          type: "kracada_tv",
          categories: JSON.stringify([
            "Personal Development",
            "Content Strategy",
          ]),
          author: "Kracada TV",
          status: "published",
          viewCount: 0,
          likeCount: 0,
          createdBy: "system",
          publishedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })),
        nextPageToken: null,
        prevPageToken: null,
        totalResults: FALLBACK_VIDEOS.length,
      };
    }

    const data = await res.json();

    if (!data.items || data.items.length === 0) {
      // Return fallback videos if no results
      return {
        items: FALLBACK_VIDEOS.map((video) => ({
          ...video,
          type: "kracada_tv",
          categories: JSON.stringify([
            "Personal Development",
            "Content Strategy",
          ]),
          author: "Kracada TV",
          status: "published",
          viewCount: 0,
          likeCount: 0,
          createdBy: "system",
          publishedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })),
        nextPageToken: null,
        prevPageToken: null,
        totalResults: FALLBACK_VIDEOS.length,
      };
    }

    const mappedItems = data.items
      .filter((item: any) => item.id.videoId)
      .map((item: any) => {
        const videoId = item.id.videoId;

        return {
          id: videoId,
          title: item.snippet.title,
          description: item.snippet.description,
          videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnailImage:
            item.snippet.thumbnails?.high?.url ||
            item.snippet.thumbnails?.medium?.url ||
            item.snippet.thumbnails?.default?.url ||
            "",
          duration: null,
          type: "kracada_tv",
          categories: JSON.stringify([
            "Personal Development",
            "Content Strategy",
          ]),
          author: item.snippet.channelTitle?.trim() || "Unknown",
          status: "published",
          viewCount: 0,
          likeCount: 0,
          createdBy: "system",
          publishedAt: item.snippet.publishTime,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      });

    return {
      items: mappedItems,
      nextPageToken: data.nextPageToken ?? null,
      prevPageToken: data.prevPageToken ?? null,
      totalResults: data.pageInfo?.totalResults ?? null,
    };
  } catch (error) {
    console.error("Failed to fetch YouTube videos:", error);
    // Return fallback videos on any error
    return {
      items: FALLBACK_VIDEOS.map((video) => ({
        ...video,
        type: "kracada_tv",
        categories: JSON.stringify([
          "Personal Development",
          "Content Strategy",
        ]),
        author: "Kracada TV",
        status: "published",
        viewCount: 0,
        likeCount: 0,
        createdBy: "system",
        publishedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
      nextPageToken: null,
      prevPageToken: null,
      totalResults: FALLBACK_VIDEOS.length,
    };
  }
}
/**
 * Get a single news post by ID or slug
 */
export async function getNewsPostAction(identifier: string) {
  try {
    // Try to find by ID first, then by slug
    const [post] = await db
      .select({
        id: newsPosts.id,
        title: newsPosts.title,
        slug: newsPosts.slug,
        description: newsPosts.description,
        content: newsPosts.content,
        featuredImage: newsPosts.featuredImage,
        featuredImageKey: newsPosts.featuredImageKey,
        categories: newsPosts.categories,
        status: newsPosts.status,
        authorId: newsPosts.authorId,
        viewCount: newsPosts.viewCount,
        likeCount: newsPosts.likeCount,
        commentCount: newsPosts.commentCount,
        publishedAt: newsPosts.publishedAt,
        createdAt: newsPosts.createdAt,
        updatedAt: newsPosts.updatedAt,
        author: {
          id: admins.id,
          firstName: admins.firstName,
          lastName: admins.lastName,
          email: admins.email,
        },
      })
      .from(newsPosts)
      .leftJoin(admins, eq(newsPosts.authorId, admins.id))
      .where(or(eq(newsPosts.id, identifier), eq(newsPosts.slug, identifier)))
      .limit(1);

    if (!post) {
      return {
        success: false,
        message: "News post not found",
      };
    }

    return {
      success: true,
      data: {
        ...post,
        categories: post.categories ? JSON.parse(post.categories) : [],
      },
    };
  } catch (error) {
    console.error("Error fetching news post:", error);
    return {
      success: false,
      message: "Failed to fetch news post",
    };
  }
}

/**
 * Increment a news post's view count.
 *
 * Kept separate from getNewsPostAction so reads stay cacheable and the write
 * can run after the response (see `after()` in the article page).
 */
export async function incrementNewsPostViewAction(postId: string) {
  try {
    await db
      .update(newsPosts)
      .set({ viewCount: sql`${newsPosts.viewCount} + 1` })
      .where(eq(newsPosts.id, postId));
  } catch (error) {
    console.error("Error incrementing news post view count:", error);
  }
}

/**
 * Toggle like on a news post (Requires login)
 */
export async function toggleNewsPostLikeAction(postId: string) {
  try {
    const { auth } = await import("@/auth");
    const session = await auth();

    if (!session?.user?.id) {
      return {
        success: false,
        message: "You must be logged in to like posts",
      };
    }

    const userId = session.user.id;

    // Check if user has already liked the post
    const existingLike = await db
      .select()
      .from(newsPostLikes)
      .where(
        and(eq(newsPostLikes.postId, postId), eq(newsPostLikes.userId, userId)),
      )
      .limit(1);

    if (existingLike.length > 0) {
      // Unlike: Remove the like
      await db
        .delete(newsPostLikes)
        .where(
          and(
            eq(newsPostLikes.postId, postId),
            eq(newsPostLikes.userId, userId),
          ),
        );

      // Decrement like count
      await db
        .update(newsPosts)
        .set({ likeCount: sql`${newsPosts.likeCount} - 1` })
        .where(eq(newsPosts.id, postId));

      revalidatePath(`/news/${postId}`);

      return {
        success: true,
        liked: false,
        message: "Post unliked",
      };
    } else {
      // Like: Add the like
      await db.insert(newsPostLikes).values({
        postId,
        userId,
      });

      // Increment like count
      await db
        .update(newsPosts)
        .set({ likeCount: sql`${newsPosts.likeCount} + 1` })
        .where(eq(newsPosts.id, postId));

      revalidatePath(`/news/${postId}`);

      return {
        success: true,
        liked: true,
        message: "Post liked",
      };
    }
  } catch (error) {
    console.error("Error toggling post like:", error);
    return {
      success: false,
      message: "Failed to toggle like",
    };
  }
}

/**
 * Check if current user has liked a post
 */
export async function checkNewsPostLikedAction(postId: string) {
  try {
    const { auth } = await import("@/auth");
    const session = await auth();

    if (!session?.user?.id) {
      return { success: true, liked: false };
    }

    const userId = session.user.id;

    const existingLike = await db
      .select()
      .from(newsPostLikes)
      .where(
        and(eq(newsPostLikes.postId, postId), eq(newsPostLikes.userId, userId)),
      )
      .limit(1);

    return {
      success: true,
      liked: existingLike.length > 0,
    };
  } catch (error) {
    console.error("Error checking post like:", error);
    return {
      success: false,
      message: "Failed to check like status",
    };
  }
}

/**
 * Create a comment on a news post
 */
export async function createNewsCommentAction(data: CreateNewsCommentData) {
  try {
    const { auth } = await import("@/auth");
    const session = await auth();
    let userId: string | null = null;
    let userName: string | null = null;
    let userAvatar: string | null = null;

    // If user is logged in, get their info
    if (session?.user?.id) {
      userId = session.user.id;
      const [user] = await db
        .select({
          firstName: users.firstName,
          lastName: users.lastName,
          fullName: users.fullName,
          profilePicture: users.profilePicture,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (user) {
        userName =
          user.firstName && user.lastName
            ? `${user.firstName} ${user.lastName}`
            : user.fullName;
        userAvatar = user.profilePicture;
      }
    } else {
      // For non-logged-in users, require a username
      if (!data.userName || data.userName.trim().length === 0) {
        return {
          success: false,
          message: "Please provide your name",
        };
      }
      userName = data.userName.trim();
    }

    // Validate data
    const validatedData = createCommentSchema.parse(data);

    // Create the comment
    const [newComment] = await db
      .insert(newsComments)
      .values({
        postId: validatedData.postId,
        userId,
        userName: userName || "Anonymous",
        userAvatar,
        commentText: validatedData.commentText,
      })
      .returning();

    // Increment comment count
    await db
      .update(newsPosts)
      .set({ commentCount: sql`${newsPosts.commentCount} + 1` })
      .where(eq(newsPosts.id, validatedData.postId));

    revalidatePath(`/news/${validatedData.postId}`);

    return {
      success: true,
      message: "Comment posted successfully",
      data: newComment,
    };
  } catch (error) {
    console.error("Error creating comment:", error);

    if (error instanceof z.ZodError) {
      return { success: false, message: error.errors[0].message };
    }

    return {
      success: false,
      message: "Failed to post comment",
    };
  }
}

/**
 * Get comments for a news post
 */
export async function getNewsCommentsAction(postId: string) {
  try {
    const comments = await db
      .select()
      .from(newsComments)
      .where(eq(newsComments.postId, postId))
      .orderBy(desc(newsComments.createdAt));

    return {
      success: true,
      data: comments,
    };
  } catch (error) {
    console.error("Error fetching comments:", error);
    return {
      success: false,
      message: "Failed to fetch comments",
    };
  }
}

/**
 * Helper function to generate a unique slug
 */
export async function generateUniqueNewsSlugAction(title: string) {
  try {
    let slug = generateSlug(title);
    let counter = 1;

    // Check if slug exists
    while (true) {
      const existing = await db
        .select()
        .from(newsPosts)
        .where(eq(newsPosts.slug, slug))
        .limit(1);

      if (existing.length === 0) {
        break;
      }

      // Append counter to make it unique
      slug = `${generateSlug(title)}-${counter}`;
      counter++;
    }

    return {
      success: true,
      slug,
    };
  } catch (error) {
    console.error("Error generating slug:", error);
    return {
      success: false,
      message: "Failed to generate slug",
    };
  }
}

/**
 * Get all news posts for admin management (includes all statuses)
 */
export async function getAdminNewsPostsAction(params?: {
  page?: number;
  limit?: number;
  status?: "draft" | "published" | "archived" | "all";
  search?: string;
}) {
  try {
    // Verify user is admin
    const admin = await getCurrentAdmin();

    const page = params?.page || 1;
    const limit = params?.limit || 10;
    const offset = (page - 1) * limit;

    // Build where conditions
    const conditions = [];

    if (params?.status && params.status !== "all") {
      conditions.push(eq(newsPosts.status, params.status));
    }

    if (params?.search) {
      conditions.push(
        or(
          ilike(newsPosts.title, `%${params.search}%`),
          ilike(newsPosts.description, `%${params.search}%`),
        ),
      );
    }

    // Query all posts (regardless of status) with author info
    const posts = await db
      .select({
        id: newsPosts.id,
        title: newsPosts.title,
        slug: newsPosts.slug,
        description: newsPosts.description,
        categories: newsPosts.categories,
        status: newsPosts.status,
        authorId: newsPosts.authorId,
        viewCount: newsPosts.viewCount,
        likeCount: newsPosts.likeCount,
        commentCount: newsPosts.commentCount,
        publishedAt: newsPosts.publishedAt,
        createdAt: newsPosts.createdAt,
        updatedAt: newsPosts.updatedAt,
        author: {
          id: admins.id,
          firstName: admins.firstName,
          lastName: admins.lastName,
        },
      })
      .from(newsPosts)
      .leftJoin(admins, eq(newsPosts.authorId, admins.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(newsPosts.createdAt))
      .limit(limit)
      .offset(offset);

    // Get total count for pagination
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(newsPosts)
      .where(conditions.length > 0 ? and(...conditions) : undefined);

    // Parse categories
    const postsWithParsedCategories = posts.map((post) => ({
      ...post,
      categories: post.categories ? JSON.parse(post.categories) : [],
    }));

    return {
      success: true,
      data: {
        posts: postsWithParsedCategories,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      },
    };
  } catch (error) {
    console.error("Error fetching admin news posts:", error);

    if (error instanceof Error) {
      return { success: false, message: error.message };
    }

    return {
      success: false,
      message: "Failed to fetch news posts",
    };
  }
}
