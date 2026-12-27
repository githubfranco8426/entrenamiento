"use client";

import { TrendingUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LoadSuggestion } from "@/lib/training/next-load";

const kg = (value: number) => `${String(value).replace(".", ",")} kg`;

const COPY: Record<LoadSuggestion["kind"], { title: string; text: (s: LoadSuggestion) => string }> = {
  weight: {
    title: "Te toca subir",
    text: (s) => `La vez pasada completaste todo con ${kg(s.previousWeightKg)}. Hoy prueba ${kg(s.weightKg)}, unas ${s.reps} reps.`,
  },
  reps: {
    title: "Te toca una repetición más",
    text: (s) => `La vez pasada completaste todo con ${kg(s.previousWeightKg)}. Hoy busca ${s.reps} reps con el mismo peso.`,
  },
  hold: {
    title: "Mantén lo que ya subiste",
    text: (s) => `La vez pasada hiciste ${kg(s.weightKg)}. Repítelo y busca ${s.reps} reps.`,
  },
};

export function LoadSuggestionCard({
  suggestion,
  accepted,
  locked,
  onChange,
}: {
  suggestion: LoadSuggestion;
  accepted: boolean;
  /** Con series ya hechas no se cambia el objetivo a mitad de camino. */
  locked: boolean;
  onChange: (accepted: boolean) => void;
}) {
  if (locked && !accepted) return null;
  const copy = COPY[suggestion.kind];

  return (
    <div className="flex flex-col gap-3 border-b border-border bg-primary/10 px-4 py-3" role="status">
      <div className="flex items-start gap-2.5">
        <TrendingUpIcon className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <p className="font-heading text-base font-bold text-foreground">{copy.title}</p>
          <p className="text-sm text-foreground">
            {accepted ? `Tu objetivo de hoy: ${kg(suggestion.weightKg)} × ${suggestion.reps} reps.` : copy.text(suggestion)}
          </p>
        </div>
      </div>
      {!locked &&
        (accepted ? (
          <Button type="button" variant="outline" className="h-11" onClick={() => onChange(false)}>
            Volver al plan
          </Button>
        ) : (
          <Button type="button" className="h-11" onClick={() => onChange(true)}>
            Usar {kg(suggestion.weightKg)} × {suggestion.reps}
          </Button>
        ))}
    </div>
  );
}
