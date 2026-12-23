import { authOgImage, ogSize } from "@/components/app/auth-og";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Sign in to rootmail";

export default function Image() {
  return authOgImage("Welcome back.", "See what happened next.");
}
