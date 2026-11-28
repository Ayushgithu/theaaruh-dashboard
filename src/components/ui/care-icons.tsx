import { Ban, Droplet, Droplets, Feather, Flame, Hand, Leaf, Shirt, Sparkles, Sun, WashingMachine, Wind, type LucideIcon } from "lucide-react";
import { CARE_ICONS, careIconLabel } from "@/lib/extras";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  cotton: Leaf, silk: Sparkles, linen: Feather, georgette: Wind, rayon: Shirt,
  handwash: Hand, machinewash: WashingMachine, coldwash: Droplet, nobleach: Ban, notumble: Wind,
  shadedry: Sun, lowiron: Flame, dryclean: Sparkles, washseparately: Droplets,
};

/** Fabric & care icons shown on the product page (the owner ticks them for each product in the dashboard). */
export function CareIcons({ keys, className }: { keys?: string[]; className?: string }) {
  const list = (keys ?? []).filter((k) => CARE_ICONS.some((c) => c.key === k));
  if (!list.length) return null;
  return (
    <ul aria-label="Fabric and care" className={cn("flex flex-wrap gap-3", className)}>
      {list.map((k) => {
        const Icon = ICONS[k] ?? Shirt;
        return (
          <li key={k} className="flex w-[4.5rem] flex-col items-center gap-1.5 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-primary"><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="text-[11px] leading-tight text-body">{careIconLabel(k)}</span>
          </li>
        );
      })}
    </ul>
  );
}