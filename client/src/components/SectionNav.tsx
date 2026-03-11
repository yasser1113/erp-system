/**
 * SectionNav.tsx
 * Sticky left-side section navigator (SMACC-style).
 * Uses IntersectionObserver to highlight the active section on scroll.
 * Shows error badge per section for inline validation feedback.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

export interface SectionDef {
  id: string;
  label: string;
  icon: LucideIcon;
  errorCount?: number;
}

interface SectionNavProps {
  sections: SectionDef[];
  /** The scrollable container ref (defaults to window if not provided) */
  scrollContainer?: React.RefObject<HTMLElement>;
  className?: string;
}

export function SectionNav({ sections, scrollContainer, className }: SectionNavProps) {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "");
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    // Clean up previous observer
    if (observerRef.current) observerRef.current.disconnect();

    const root = scrollContainer?.current ?? null;

    observerRef.current = new IntersectionObserver(
      (entries) => {
        // Find the topmost intersecting entry
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        root,
        rootMargin: "-80px 0px -60% 0px",
        threshold: 0,
      }
    );

    sections.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observerRef.current!.observe(el);
    });

    return () => observerRef.current?.disconnect();
  }, [sections, scrollContainer]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const offset = 72; // sticky header height
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top, behavior: "smooth" });
    setActiveId(id);
  };

  return (
    <nav
      className={cn(
        "sticky top-[56px] h-fit w-44 shrink-0 rounded-lg border bg-background shadow-sm overflow-hidden",
        className
      )}
      aria-label="تنقل الأقسام"
    >
      <ul className="py-1">
        {sections.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeId === sec.id;
          const hasErrors = (sec.errorCount ?? 0) > 0;

          return (
            <li key={sec.id}>
              <button
                type="button"
                onClick={() => scrollTo(sec.id)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors relative",
                  isActive
                    ? "bg-primary/8 text-primary font-semibold"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                )}
              >
                {/* Active indicator */}
                {isActive && (
                  <span className="absolute right-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-primary rounded-l-full" />
                )}
                <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-primary" : "")} />
                <span className="flex-1 text-right truncate">{sec.label}</span>
                {hasErrors && (
                  <span className="shrink-0 min-w-[18px] h-[18px] rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center px-1">
                    {sec.errorCount}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
