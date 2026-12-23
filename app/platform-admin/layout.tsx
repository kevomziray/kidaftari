import type { Metadata } from "next";
import "./admin.css";
import { AdminDocumentLanguage } from "@/components/platform-admin/admin-document-language";

export const metadata: Metadata = {
  title: { default: "Platform Admin", template: "%s | KREDOO Platform Admin" },
  robots: { index: false, follow: false },
};

export default function PlatformAdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="pa-root">
      <AdminDocumentLanguage />
      {children}
    </div>
  );
}
