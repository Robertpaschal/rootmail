import { authOgImage, ogSize } from "@/components/app/auth-og";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Create your rootmail account";

export default function Image() {
  return authOgImage("Send it.", "See what happens next.");
}
