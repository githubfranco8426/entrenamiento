"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DumbbellIcon, MoreHorizontalIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_LINKS } from "@/components/nav-links";
import { NavigationPending } from "@/components/navigation-pending";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const PRIMARY_PATHS = ["/dashboard", "/routines", "/program", "/data"];
const MOBILE_LABELS: Record<string, string> = { "/routines": "Entrenar", "/data": "Progreso" };
const primaryLinks = PRIMARY_PATHS.map((href) => NAV_LINKS.find((link) => link.href === href)!);
const moreLinks = NAV_LINKS.filter((link) => !PRIMARY_PATHS.includes(link.href));
const itemClass = "relative flex min-w-0 min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-muted-foreground transition-colors";

export function AppMobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const moreActive = moreLinks.some((link) => pathname.startsWith(link.href));

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-sidebar-border bg-sidebar/95 px-1.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden" aria-label="Navegación principal">
        {primaryLinks.map((link) => {
          const Icon = link.href === "/routines" ? DumbbellIcon : link.icon;
          const active = pathname.startsWith(link.href);
          return (
            <Link key={link.href} href={link.href} aria-current={active ? "page" : undefined} className={cn(itemClass, active && "font-semibold text-primary")}>
              {active && <span aria-hidden="true" className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" />}
              <Icon className="size-[22px] shrink-0" />
              <span className="truncate max-w-full">{MOBILE_LABELS[link.href] ?? link.label}</span>
              <NavigationPending />
            </Link>
          );
        })}
        <button type="button" className={cn(itemClass, moreActive && "font-semibold text-primary")} aria-label="Más secciones" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <MoreHorizontalIcon className="size-[22px]" /><span>Más</span>
        </button>
      </nav>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-sm" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>Más secciones</DialogTitle></DialogHeader>
          <div className="grid gap-2">
            {moreLinks.map((link) => {
              const Icon = link.icon;
              const active = pathname.startsWith(link.href);
              return (
                <Link key={link.href} href={link.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm hover:bg-accent", active && "bg-primary/10 text-primary")}>
                  <Icon className="size-5" />{link.label}
                </Link>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
