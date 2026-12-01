import { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { after } from "next/server";
import {
  getEntertainmentPostAction,
  incrementEntertainmentPostViewAction,
} from "@/app/actions/entertainment-actions";
import { LifestyleArticlePageClient } from "@/components/specific/lifestyle/LifestyleArticlePageClient";

interface LifestyleArticlePageProps {
  params: Promise<{
    id: string;
  }>;
}

// Cache the rendered article and revalidate it periodically instead of
// hitting the database on every request.
export const revalidate = 300;

const getEntertainmentPost = cache(getEntertainmentPostAction);

export async function generateMetadata({
  params,
}: LifestyleArticlePageProps): Promise<Metadata> {
  const { id } = await params;
  const result = await getEntertainmentPost(id);

  if (!result.success || !result.data) {
    return {
      title: "Post Not Found | Kracada",
    };
  }

  const post = result.data;

  return {
    title: `${post.title} | Kracada Entertainment`,
    description: post.description || post.content.substring(0, 160),
  };
}

export default async function LifestyleArticlePage({
  params,
}: LifestyleArticlePageProps) {
  const { id } = await params;

  // Fetch post from database
  const result = await getEntertainmentPost(id);

  if (!result.success || !result.data) {
    notFound();
  }

  const post = result.data;

  // Check if the post is not published (unless user is the author)
  if (post.status !== "published") {
    // TODO: Add author check to allow authors to view their own drafts
    notFound();
  }

  after(() => incrementEntertainmentPostViewAction(post.id));

  return <LifestyleArticlePageClient post={post} />;
}
