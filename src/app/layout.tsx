import { previewPin } from "@/lib/preview-pin";
import type { Metadata } from "next";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource/poppins/800.css";
import "./globals.css";
import { FeedbackProvider } from "@/components/feedback";

export const metadata: Metadata = {
  title: { default: "HI Digital Team", template: "%s · HI Digital Team" },
  description: "Internal dashboard for HI Digital Solution LLP",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        {process.env.DASHBOARD_ENV === "preview" && (
          <div className="bg-amber-200 px-4 py-2 text-center text-sm font-semibold text-slate-950">
            {previewPin() ? "Preview · Changes here do not reach the live site" : "Preview · Test data only · Do not enter real employee or client details"} ·{" "}
            <a href="/login" className="underline">Switch profile</a>
          </div>
        )}
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
