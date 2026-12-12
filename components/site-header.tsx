"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { BrandLockup } from "@/components/brand-lockup";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "cn";
import type { AppMode } from "@/lib/types";

function linksFor(mode: AppMode) {
  if (mode === "demo") {
    return [
      { href: "/", label: "Explore" },
      { href: "/demo-reviews", label: "Your demo reviews" },
    ];
  }
  return [
      { href: "/", label: "Explore" },
      { href: "/my-reviews", label: "My reviews" },
    { href: "/suggest-building", label: "Suggest a building" },
  ];
}

function isCurrent(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SignOutButton({ className }: { className?: string }) {
  return (
    <form action="/auth/sign-out" method="post">
      <Button type="submit" variant="outline" size="sm" className={className}>
        Sign out
      </Button>
    </form>
  );
}

export function SiteHeader({
  mode,
  username,
  avatarUrl,
  signedIn,
}: {
  mode: AppMode;
  username: string | null;
  avatarUrl: string | null;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const links = linksFor(mode);

  return (
    <header className="border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="min-w-0 text-foreground">
          <BrandLockup />
        </Link>

        <div className="flex items-center gap-2">
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isCurrent(pathname, link.href) ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
                  isCurrent(pathname, link.href) && "bg-muted text-foreground",
                )}
              >
                {link.label}
              </Link>
            ))}
            {mode === "live" ? (
              signedIn ? (
                <span className="ml-1 flex items-center gap-2">
                  <UserAvatar name={username ?? "Member"} src={avatarUrl} />
                  <span className="max-w-40 truncate text-sm text-foreground">{username}</span>
                  <SignOutButton />
                </span>
              ) : (
                <Button asChild size="sm" className="ml-1">
                  <Link href="/login">Sign in</Link>
                </Button>
              )
            ) : null}
          </nav>

          {mode === "live" ? (
            <div className="flex items-center gap-2 md:hidden">
              {signedIn ? (
                <>
                  <UserAvatar name={username ?? "Member"} src={avatarUrl} />
                  <span className="max-w-24 truncate text-sm text-foreground">{username}</span>
                  <SignOutButton />
                </>
              ) : (
                <Button asChild size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
              )}
            </div>
          ) : null}

          <Sheet>
            <SheetTrigger asChild>
              <Button type="button" variant="outline" size="icon" className="md:hidden" aria-label="Open menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>
                  <BrandLockup />
                </SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label="Mobile">
                {links.map((link) => (
                  <SheetClose asChild key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={isCurrent(pathname, link.href) ? "page" : undefined}
                      className={cn(
                        "rounded-lg px-3 py-3 text-base hover:bg-muted",
                        isCurrent(pathname, link.href) && "bg-muted",
                      )}
                    >
                      {link.label}
                    </Link>
                  </SheetClose>
                ))}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
