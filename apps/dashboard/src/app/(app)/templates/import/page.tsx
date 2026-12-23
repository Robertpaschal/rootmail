import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { ImportTemplate } from "./import-template";

export const metadata: Metadata = { title: "Import template" };

export default function ImportTemplatePage() {
  return (
    <>
      <PageHeader
        title="Import a template"
        backHref="/templates"
        backLabel="Templates"
        description="Upload or paste HTML from anywhere, preview it, and save it as a template."
      />
      <ImportTemplate />
    </>
  );
}
