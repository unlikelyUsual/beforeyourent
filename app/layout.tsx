import type { Metadata } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/auth";
import { APP_NAME } from "@/lib/copy";
import { getAppMode } from "@/lib/supabase/env";
import "./globals.css";

const description =
  "Read a Bangkok building before you rent. Separate notes for the building, the unit type, and the owner or agent.";

export async function generateMetadata(): Promise<Metadata> {
  const mode = getAppMode();
  return {
    metadataBase: new URL("http://localhost:3000"),
    title: {
      default: APP_NAME,
      template: `%s · ${APP_NAME}`,
    },
    description:
      mode === "demo"
        ? "A local prototype for reading fictional sample rental notes and trying a demo review form. Not a live review service."
        : description,
    robots: { index: false, follow: false },
    openGraph: {
      title: APP_NAME,
      description,
      siteName: APP_NAME,
    },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const viewer = await getViewer();

  return (
    <html lang="en">
      <body className="antialiased">
        <TooltipProvider>
          <a className="skip-link" href="#main">
            Skip to content
          </a>
          <div className="flex min-h-dvh flex-col">
            <div className="sticky top-0 z-40">
              <SiteHeader
                mode={viewer.mode}
                username={viewer.username}
                avatarUrl={viewer.avatarUrl}
                signedIn={viewer.userId !== null}
              />
            </div>
            <main id="main" className="flex-1">
              {children}
            </main>
            <SiteFooter mode={viewer.mode} />
          </div>
        </TooltipProvider>
      </body>
    </html>
  );
}
