import { permanentRedirect } from "next/navigation";

// Docs live with the developer pitch now (audience doctrine): the main site
// carries zero developer surface.
export default function DocsRedirect() {
  permanentRedirect("https://developers.rootmail.io/docs");
}
