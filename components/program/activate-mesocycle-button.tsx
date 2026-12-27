"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ActivateMesocycleButton({ mesocycleId }: { mesocycleId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function handleClick() {
    setLoading(true);
    const res = await fetch(`/api/mesocycles/${mesocycleId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activate: true }),
    });
    setLoading(false);
    setConfirming(false);
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "Error desconocido" }));
      toast.error(error);
      return;
    }
    toast.success("Bloque activado");
    router.refresh();
  }

  if (!confirming) {
    return (
      <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
        Activar
      </Button>
    );
  }

  return (
    <div className="flex max-w-44 flex-col items-end gap-2" role="group" aria-label="Confirmar cambio de bloque">
      <p className="text-right text-xs text-muted-foreground">Se cierra tu bloque actual y empieza este.</p>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={loading}>
          Cancelar
        </Button>
        <Button size="sm" onClick={handleClick} disabled={loading}>
          {loading ? "Activando..." : "Empezar"}
        </Button>
      </div>
    </div>
  );
}
