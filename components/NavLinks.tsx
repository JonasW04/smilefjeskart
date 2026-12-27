"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type FocusEvent, useCallback, useEffect, useRef, useState } from "react";

export const NAV = [
  { href: "/", label: "Kart", emoji: "🗺️" },
  { href: "/siste", label: "Ferskt", emoji: "🥐" },
  { href: "/varsling", label: "Varsling", emoji: "🔔" },
  { href: "/kommune", label: "Kommuner", emoji: "📍" },
  { href: "/rapport", label: "Rapport", emoji: "📰" },
  { href: "/analyse", label: "Analyse", emoji: "📊" },
  { href: "/quiz", label: "Quiz", emoji: "🎲" },
  { href: "/prediksjon", label: "Spåkula", emoji: "🔮" },
  { href: "/om", label: "Om", emoji: "💡" },
] as const;

const SCROLL_EPSILON = 2;
// 28px knapp + 12px gradient-padding (40px) + 5px fokusring + 3px luft
const CUE_CLEARANCE = 48;
// Tilsvarer p-1.5 (6px) slik at fokusringen ikke klippes ved ytterkantene
const EDGE_PADDING = 6;

/**
 * Menyen er én rad på alle skjermbredder. Når den ikke får plass, kan den rulles sidelengs,
 * og kanter med flere lenker viser tydelige rulleindikatorer som oppdateres ved rulling og
 * størrelsesendring. Med mus vises et tynt rullefelt (et vanlig musehjul ruller ikke sidelengs);
 * på berøringsskjerm skjules det. Padding rundt lenkene gir plass til fokusringen, som ellers
 * ville blitt klippet av rullefeltet.
 */
export default function NavLinks() {
  const path = usePathname();
  const ref = useRef<HTMLUListElement>(null);
  const leftBtnRef = useRef<HTMLButtonElement>(null);
  const rightBtnRef = useRef<HTMLButtonElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });

  const updateScrollState = useCallback(() => {
    const ul = ref.current;
    if (!ul) return;
    const left = ul.scrollLeft > SCROLL_EPSILON;
    const right = ul.scrollLeft + ul.clientWidth < ul.scrollWidth - SCROLL_EPSILON;
    // Hvis en fokusert rulleknapp forsvinner ved enden av rullingen, behold fokus i menyen.
    if (!left && leftBtnRef.current && document.activeElement === leftBtnRef.current) {
      ul.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
    } else if (!right && rightBtnRef.current && document.activeElement === rightBtnRef.current) {
      const links = ul.querySelectorAll<HTMLElement>("a");
      links[links.length - 1]?.focus({ preventScroll: true });
    }
    setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // Rull den aktive lenken inn i synsfeltet, uten å flytte resten av siden (scrollIntoView ville gjort det).
  useEffect(() => {
    const ul = ref.current;
    if (!ul) return;
    const aktiv = ul.querySelector<HTMLElement>('[aria-current="page"]');
    if (aktiv && ul.scrollWidth > ul.clientWidth) {
      ul.scrollLeft = aktiv.offsetLeft - (ul.clientWidth - aktiv.offsetWidth) / 2;
    }
    updateScrollState();
  }, [path, updateScrollState]);

  useEffect(() => {
    const ul = ref.current;
    if (!ul) return;
    updateScrollState();
    ul.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScrollState) : null;
    ro?.observe(ul);
    return () => {
      ul.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      ro?.disconnect();
    };
  }, [updateScrollState]);

  const scrollMenu = (direction: -1 | 1) => {
    const ul = ref.current;
    if (!ul) return;
    const step = Math.max(140, Math.round(ul.clientWidth * 0.85));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ul.scrollBy({ left: direction * step, behavior: reduced ? "auto" : "smooth" });
  };

  // Sørg for at lenken som får tastaturfokus rulles klar av venstre/høyre rulleknapp og fokusringen forblir synlig.
  const handleFocus = (e: FocusEvent<HTMLUListElement>) => {
    const ul = ref.current;
    const target = e.target as HTMLElement | null;
    if (!ul || !target || target === ul || ul.scrollWidth <= ul.clientWidth) return;
    // Ved museklikk kan rulling mellom mousedown og mouseup flytte lenken bort fra pekeren.
    if (!target.matches(":focus-visible")) return;

    const ulRect = ul.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const currentScroll = ul.scrollLeft;
    const maxScroll = ul.scrollWidth - ul.clientWidth;
    const targetLeftInUl = currentScroll + (targetRect.left - ulRect.left);
    const targetRightInUl = currentScroll + (targetRect.right - ulRect.left);

    const leftClearance = targetLeftInUl <= CUE_CLEARANCE ? EDGE_PADDING : CUE_CLEARANCE;
    const rightClearance = targetRightInUl >= ul.scrollWidth - CUE_CLEARANCE ? EDGE_PADDING : CUE_CLEARANCE;

    let nextScroll = currentScroll;
    if (targetLeftInUl - currentScroll < leftClearance) {
      nextScroll = targetLeftInUl - leftClearance;
    } else if (targetRightInUl - currentScroll > ul.clientWidth - rightClearance) {
      nextScroll = targetRightInUl - (ul.clientWidth - rightClearance);
    }

    nextScroll = Math.max(0, Math.min(maxScroll, nextScroll));
    if (Math.abs(nextScroll - currentScroll) > 0.5) {
      ul.scrollLeft = nextScroll;
    }
    updateScrollState();
  };

  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      {overflow.left && (
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center bg-gradient-to-r from-paper via-paper/90 to-transparent pr-3">
          <button
            ref={leftBtnRef}
            type="button"
            tabIndex={-1}
            onClick={() => scrollMenu(-1)}
            aria-label="Rull menyen til venstre"
            className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-line/25 bg-paper/95 text-ink shadow-xs transition-colors hover:border-line hover:bg-card"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M10 3.5L5.5 8L10 12.5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}

      <ul
        ref={ref}
        onFocus={handleFocus}
        className="relative -my-1.5 flex min-w-0 flex-1 scroll-px-12 items-center gap-1 overflow-x-auto overscroll-x-contain p-1.5 [scrollbar-width:thin] pointer-coarse:[scrollbar-width:none] sm:gap-2 pointer-coarse:[&::-webkit-scrollbar]:hidden [&>li]:shrink-0 [&>li:first-child]:ml-auto"
      >
        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-2 py-1.5 text-sm font-bold transition-colors sm:px-3 ${
                  active
                    ? "border-line bg-ink text-paper"
                    : "border-transparent text-ink hover:border-line hover:bg-card"
                }`}
              >
                <span aria-hidden>{n.emoji}</span>
                {n.label}
              </Link>
            </li>
          );
        })}
      </ul>

      {overflow.right && (
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center bg-gradient-to-l from-paper via-paper/90 to-transparent pl-3">
          <button
            ref={rightBtnRef}
            type="button"
            tabIndex={-1}
            onClick={() => scrollMenu(1)}
            aria-label="Rull menyen til høyre"
            className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-line/25 bg-paper/95 text-ink shadow-xs transition-colors hover:border-line hover:bg-card"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M6 3.5L10.5 8L6 12.5"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
