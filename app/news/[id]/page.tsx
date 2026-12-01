import { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { after } from "next/server";
import {
  getNewsPostAction,
  incrementNewsPostViewAction,
} from "@/app/(dashboard)/actions/news-actions";
import { NewsArticlePageClient } from "@/components/specific/news/NewsArticlePageClient";

interface NewsArticlePageProps {
  params: Promise<{
    id: string;
  }>;
}

// Cache the rendered article and revalidate it periodically instead of
// hitting the database on every request.
export const revalidate = 600;

// `cache()` dedupes the lookup between generateMetadata and the page render,
// so one request only reads the post once.
const getNewsPost = cache(getNewsPostAction);

export async function generateMetadata({
  params,
}: NewsArticlePageProps): Promise<Metadata> {
  const { id } = await params;
  const result = await getNewsPost(id);

  if (!result.success || !result.data) {
    return {
      title: "Post Not Found | Kracada News",
    };
  }

  const post = result.data;

  return {
    title: `${post.title} | Kracada News`,
    description: post.description || post.content.substring(0, 160),
  };
}

export default async function NewsArticlePage({
  params,
}: NewsArticlePageProps) {
  const { id } = await params;

  // Fetch post from database
  const result = await getNewsPost(id);

  if (!result.success || !result.data) {
    notFound();
  }

  const post = result.data;

  // Check if the post is not published
  if (post.status !== "published") {
    notFound();
  }

  // Track the view after the response has been sent. This runs once per
  // rendered request instead of twice (metadata + page), and never blocks
  // the render.
  after(() => incrementNewsPostViewAction(post.id));

  return <NewsArticlePageClient post={post} />;
}
