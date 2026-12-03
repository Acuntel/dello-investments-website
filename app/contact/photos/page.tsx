import type { Metadata } from "next";
import { getDict } from "@/lib/content";
import AddPhotosPage from "@/components/AddPhotosPage";

// Private page behind the "add photos later" email link. Never a search
// result and kept out of the sitemap: it only works with a seller's own key.
export const metadata: Metadata = {
  title: "Add photos",
  robots: { index: false, follow: false, nocache: true },
};

export default function Page() {
  return <AddPhotosPage t={getDict("en").step2} lang="en" />;
}
