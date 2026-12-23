import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { adminApi } from "@/lib/admin-api";
import type { AdminBlogPost, AdminChangelogEntry } from "@/lib/types";
import { ContentTabs } from "./content-tabs";

export const metadata: Metadata = { title: "Content" };

export default async function ContentPage() {
  let posts: AdminBlogPost[] = [];
  let entries: AdminChangelogEntry[] = [];
  let error = "";
  try {
    const [b, c] = await Promise.all([adminApi.listBlogPosts(), adminApi.listChangelog()]);
    posts = b.data;
    entries = c.data;
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't load content.";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Content"
        description="Write and publish the marketing blog and changelog. Publishing updates the site at once."
      />

      {error ? (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-stopped-tint px-4 py-3 text-sm text-stopped">
          {error}
        </p>
      ) : null}

      <ContentTabs posts={posts} entries={entries} />
    </div>
  );
}
