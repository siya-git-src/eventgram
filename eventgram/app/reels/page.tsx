import { redirect } from "next/navigation";

/** The Reels tab is gone; old links go to the feed. */
export default function ReelsPage() {
  redirect("/");
}
