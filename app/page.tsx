import HeroSection from "@/components/specific/landing/HeroSection";
import NewsSection from "@/components/specific/landing/NewsSection";
import JobsSection from "@/components/specific/landing/JobsSection";
import ArticlesSection from "@/components/specific/landing/ArticlesSection";
import TravelSection from "@/components/specific/landing/TravelSection";
import {
  getLatestJobsAction,
  getLatestLifestylePostsAction,
} from "@/app/actions/home-actions";
import { EntertainmentQuizBanner } from "@/components/specific/entertainment/EntertainmentQuizBanner";
import { EntertainmentKracadaTV } from "@/components/specific/entertainment/EntertainmentKracadaTV";
import {
  getChannelVideos,
  getNewsApi,
} from "./(dashboard)/actions/news-actions";

// Revalidate the landing page periodically instead of querying on every hit.
export const revalidate = 600;

export default async function Home() {
  // Independent fetches — run them concurrently to shorten compute time.
  const [jobsResult, postsResult, newNews, youtubeVideos] = await Promise.all([
    getLatestJobsAction(),
    getLatestLifestylePostsAction(),
    getNewsApi(),
    getChannelVideos(),
  ]);

  const latestJobs = jobsResult.success ? jobsResult.data || [] : [];
  const latestPosts = postsResult.success ? postsResult.data || [] : [];

  return (
    <div style={{ scrollBehavior: "smooth" }}>
      <HeroSection />
      <NewsSection latestNews={[]} newNews={newNews.articles} />
      <EntertainmentQuizBanner />
      <JobsSection latestJobs={latestJobs} />
      <EntertainmentKracadaTV videos={youtubeVideos.items.slice(0, 3)} />
      <ArticlesSection latestPosts={latestPosts} />
      {/* <TravelSection /> */}
    </div>
  );
}
