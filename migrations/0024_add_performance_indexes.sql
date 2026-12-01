-- Performance indexes for the content tables.
--
-- These back the listing/detail queries that run on every page view:
--   * status + published_at for "published, newest first" listings
--   * foreign keys used in joins (Postgres does not index FKs automatically)
--   * bookmarks/reviews lookups by user and content
--
-- `IF NOT EXISTS` keeps the migration safe to re-run.

-- News
CREATE INDEX IF NOT EXISTS "news_posts_status_published_idx"
  ON "news_posts" ("status", "published_at");
CREATE INDEX IF NOT EXISTS "news_posts_author_idx"
  ON "news_posts" ("author_id");
CREATE INDEX IF NOT EXISTS "news_post_likes_post_idx"
  ON "news_post_likes" ("post_id");
CREATE INDEX IF NOT EXISTS "news_post_likes_user_idx"
  ON "news_post_likes" ("user_id");
CREATE INDEX IF NOT EXISTS "news_comments_post_created_idx"
  ON "news_comments" ("post_id", "created_at");

-- Lifestyle
CREATE INDEX IF NOT EXISTS "lifestyle_posts_status_published_idx"
  ON "lifestyle_posts" ("status", "published_at");
CREATE INDEX IF NOT EXISTS "lifestyle_posts_author_idx"
  ON "lifestyle_posts" ("author_id");
CREATE INDEX IF NOT EXISTS "lifestyle_post_likes_post_idx"
  ON "lifestyle_post_likes" ("post_id");
CREATE INDEX IF NOT EXISTS "lifestyle_post_likes_user_idx"
  ON "lifestyle_post_likes" ("user_id");
CREATE INDEX IF NOT EXISTS "lifestyle_comments_post_created_idx"
  ON "lifestyle_comments" ("post_id", "created_at");

-- Entertainment
CREATE INDEX IF NOT EXISTS "entertainment_posts_status_published_idx"
  ON "entertainment_posts" ("status", "published_at");
CREATE INDEX IF NOT EXISTS "entertainment_posts_author_idx"
  ON "entertainment_posts" ("author_id");
CREATE INDEX IF NOT EXISTS "entertainment_post_likes_post_idx"
  ON "entertainment_post_likes" ("post_id");
CREATE INDEX IF NOT EXISTS "entertainment_post_likes_user_idx"
  ON "entertainment_post_likes" ("user_id");
CREATE INDEX IF NOT EXISTS "entertainment_comments_post_created_idx"
  ON "entertainment_comments" ("post_id", "created_at");

-- Quizzes
CREATE INDEX IF NOT EXISTS "quizzes_status_published_idx"
  ON "quizzes" ("status", "published_at");
CREATE INDEX IF NOT EXISTS "quizzes_category_idx"
  ON "quizzes" ("category");
CREATE INDEX IF NOT EXISTS "quiz_questions_quiz_order_idx"
  ON "quiz_questions" ("quiz_id", "question_order");
CREATE INDEX IF NOT EXISTS "quiz_question_options_question_order_idx"
  ON "quiz_question_options" ("question_id", "option_order");
CREATE INDEX IF NOT EXISTS "quiz_attempts_quiz_idx"
  ON "quiz_attempts" ("quiz_id");
CREATE INDEX IF NOT EXISTS "quiz_attempts_user_idx"
  ON "quiz_attempts" ("user_id");
CREATE INDEX IF NOT EXISTS "quiz_comments_quiz_created_idx"
  ON "quiz_comments" ("quiz_id", "created_at");

-- Bookmarks
CREATE INDEX IF NOT EXISTS "bookmarks_user_created_idx"
  ON "bookmarks" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "bookmarks_content_idx"
  ON "bookmarks" ("content_type", "content_id");

-- Reviews
CREATE INDEX IF NOT EXISTS "reviews_content_idx"
  ON "reviews" ("content_type", "content_id");
CREATE INDEX IF NOT EXISTS "reviews_user_idx"
  ON "reviews" ("user_id");
CREATE INDEX IF NOT EXISTS "review_likes_review_idx"
  ON "review_likes" ("review_id");

-- Videos
CREATE INDEX IF NOT EXISTS "videos_status_type_published_idx"
  ON "videos" ("status", "type", "published_at");
CREATE INDEX IF NOT EXISTS "videos_type_idx"
  ON "videos" ("type");

-- Hospitality
CREATE INDEX IF NOT EXISTS "hotels_published_created_idx"
  ON "hotels" ("is_published", "created_at");
CREATE INDEX IF NOT EXISTS "hotels_owner_idx"
  ON "hotels" ("owner_id");
CREATE INDEX IF NOT EXISTS "hotels_category_idx"
  ON "hotels" ("category");
CREATE INDEX IF NOT EXISTS "hotels_location_idx"
  ON "hotels" ("location");

CREATE INDEX IF NOT EXISTS "restaurants_published_created_idx"
  ON "restaurants" ("is_published", "created_at");
CREATE INDEX IF NOT EXISTS "restaurants_owner_idx"
  ON "restaurants" ("owner_id");
CREATE INDEX IF NOT EXISTS "restaurants_category_idx"
  ON "restaurants" ("category");
CREATE INDEX IF NOT EXISTS "restaurants_location_idx"
  ON "restaurants" ("location");

-- Mailing list
CREATE INDEX IF NOT EXISTS "mailing_list_status_idx"
  ON "mailing_list_subscribers" ("status");
CREATE INDEX IF NOT EXISTS "mailing_list_source_idx"
  ON "mailing_list_subscribers" ("source");

-- Auth lookups
CREATE INDEX IF NOT EXISTS "users_email_lower_idx"
  ON "users" (lower("email"));
CREATE INDEX IF NOT EXISTS "user_sessions_user_active_idx"
  ON "user_sessions" ("user_id", "is_active");
CREATE INDEX IF NOT EXISTS "user_sessions_expires_at_idx"
  ON "user_sessions" ("expires_at");
