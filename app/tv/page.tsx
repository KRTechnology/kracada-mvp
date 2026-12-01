import { EntertainmentQuizBanner } from "@/components/specific/entertainment/EntertainmentQuizBanner";
import { TvHeroSection } from "@/components/specific/tv/TvHeroSection";
import { TvListingSection } from "@/components/specific/tv/TvListingSection";
import { getChannelVideos } from "@/app/(dashboard)/actions/news-actions";

// Revalidate periodically instead of querying on every request.
export const revalidate = 300;

export default async function TvPage() {
  const youtubeVideos = await getChannelVideos();

  return (
    <div className="min-h-screen">
      <TvHeroSection />
      <TvListingSection videos={youtubeVideos.items.slice(0, 9)} />

      <EntertainmentQuizBanner />
    </div>
  );
}
