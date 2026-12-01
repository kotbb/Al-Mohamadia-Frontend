"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-provider";

interface ScrollEntry {
  href: string;
  stopRestoring: () => void;
}

export function useNavigationScroll() {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const ref = useRef<HTMLDivElement>(null);
  const entry = useRef<ScrollEntry | null>(null);
  const userId = useAuth().user?.id;

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !userId) return;

    const routePath = location.pathname;
    const href = routePath + location.search;
    const storageKey = (url: string) => `al-scroll-v1:${userId}:${url}`;
    let saved = 0;
    try {
      const stored = Number(sessionStorage.getItem(storageKey(href)));
      if (Number.isFinite(stored) && stored > 0) saved = stored;
    } catch {
      // Session storage can be unavailable.
    }

    let restoring = true;
    let observer: ResizeObserver | undefined;
    let latestOffset = element.scrollTop;
    let savedHref: string | undefined;
    const trackScroll = () => {
      if (element.scrollTop !== latestOffset) savedHref = undefined;
      latestOffset = element.scrollTop;
    };
    const persist = (url: string) => {
      try {
        sessionStorage.setItem(storageKey(url), String(latestOffset));
        savedHref = url;
      } catch {
        // Session storage can be unavailable.
      }
    };
    const stopRestoring = () => {
      restoring = false;
      observer?.disconnect();
    };
    const routeEntry = { href, stopRestoring };
    entry.current = routeEntry;

    const restore = () => {
      if (!restoring) return;
      if (location.pathname + location.search !== href) {
        stopRestoring();
        return;
      }
      if (element.scrollHeight - element.clientHeight < saved && saved > 0) return;
      element.scrollTop = saved;
      trackScroll();
      stopRestoring();
    };

    const save = (event: Event) => {
      const url = event instanceof CustomEvent ? event.detail : location.pathname + location.search;
      if (typeof url !== "string") return;
      const sourceHref = url.split("#", 1)[0];
      if (sourceHref.split("?", 1)[0] !== routePath || (sourceHref === href && restoring)) return;
      trackScroll();
      routeEntry.href = sourceHref;
      persist(sourceHref);
    };

    restore();
    if (restoring) {
      observer = new ResizeObserver(restore);
      observer.observe(element);
      for (const child of Array.from(element.children)) observer.observe(child);
    }

    const interactions = ["pointerdown", "keydown", "wheel", "touchstart"];
    for (const event of interactions) element.addEventListener(event, stopRestoring, { passive: true });
    element.addEventListener("scroll", trackScroll, { passive: true });
    window.addEventListener("app-navigation-leave", save);
    window.addEventListener("pagehide", save);
    return () => {
      // Locale switches can bypass AppHistory. Keep the last offset even after pane removal.
      if (!restoring && savedHref !== routeEntry.href) persist(routeEntry.href);
      stopRestoring();
      entry.current = null;
      for (const event of interactions) element.removeEventListener(event, stopRestoring);
      element.removeEventListener("scroll", trackScroll);
      window.removeEventListener("app-navigation-leave", save);
      window.removeEventListener("pagehide", save);
    };
  }, [pathname, userId]);

  useLayoutEffect(() => {
    const current = entry.current;
    const href = location.pathname + location.search;
    if (current && current.href !== href) {
      current.stopRestoring();
      current.href = href;
    }
  }, [pathname, query]);

  return ref;
}
