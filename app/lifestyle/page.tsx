import { LifestyleListingSection } from "@/components/specific/lifestyle/LifestyleListingSection";
import { getLifestylePostsAction } from "@/app/actions/lifestyle-actions";

// Revalidate periodically instead of querying on every request. Pagination
// and filtering happen client-side, so the server only needs the first page.
export const revalidate = 600;

export default async function LifestylePage() {
  // Fetch posts from database
  const postsResult = await getLifestylePostsAction({
    page: 1,
    limit: 12,
    status: "published",
  });

  const posts = postsResult.success ? postsResult.data?.posts || [] : [];
  const pagination = postsResult.success
    ? postsResult.data?.pagination
    : { page: 1, limit: 12, total: 0, totalPages: 0 };

  return (
    <LifestyleListingSection
      activeTab="All posts"
      initialPosts={posts}
      initialPagination={pagination}
    />
  );
}
