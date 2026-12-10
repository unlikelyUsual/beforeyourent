import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DemoReviewsPanel } from "@/components/demo-reviews-panel";
import { getAppMode } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "Your demo reviews",
};

export default function DemoReviewsPage() {
  if (getAppMode() === "live") redirect("/my-reviews");
  return <DemoReviewsPanel />;
}
