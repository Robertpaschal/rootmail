import { notFound } from "next/navigation";

// A probe for the UI screens run: with RM_SCREENS=1 it throws, so the error
// page can be photographed. Everywhere else, including production, it is a 404.
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default function ScreensError() {
  if (process.env.RM_SCREENS !== "1") notFound();
  throw new Error("screens: error page check");
}
