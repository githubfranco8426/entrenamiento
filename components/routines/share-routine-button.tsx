"use client";

import { useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { CopyIcon, Share2Icon, MessageCircleIcon, LinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchWithAuthRetry } from "@/lib/supabase/fetch-with-auth-retry";
import { suggestClientTitle } from "@/lib/sharing/client-title";

interface ShareLink {
  id: string;
  token: string;
  client_name: string | null;
  title: string | null;
  view_count: number;
  last_viewed_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

const linkUrl = (token: string) => `${window.location.origin}/r/${token}`;

function whatsappUrl(link: ShareLink, fallbackTitle: string) {
  const routineTitle = link.title ?? fallbackTitle;
  const greeting = link.client_name ? `Hola ${link.client_name}! ` : "Hola! ";
  const text = `${greeting}Te dejo tu rutina "${routineTitle}": ${linkUrl(link.token)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function ShareRoutineButton({ routineId, routineTitle }: { routineId: string; routineTitle: string }) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [clientName, setClientName] = useState("");
  const [title, setTitle] = useState(() => suggestClientTitle(routineTitle));
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);

  async function loadLinks() {
    const res = await fetchWithAuthRetry(`/api/routines/${routineId}/share`);
    if (!res.ok) {
      setLinks([]);
      return toast.error("No se pudieron cargar los enlaces");
    }
    setLinks((await res.json()).links);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) void loadLinks();
  }

  async function createLink(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    const res = await fetchWithAuthRetry(`/api/routines/${routineId}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientName, message, title }),
    });
    setCreating(false);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(body.error ?? "No se pudo crear el enlace");
    setLinks((prev) => [body.link, ...(prev ?? [])]);
    setClientName("");
    setMessage("");
    setTitle(suggestClientTitle(routineTitle));
    await copy(body.link.token);
  }

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(linkUrl(token));
      toast.success("Enlace copiado");
    } catch {
      toast.info(linkUrl(token));
    }
  }

  async function revoke(link: ShareLink) {
    if (!window.confirm(`¿Desactivar el enlace${link.client_name ? ` de ${link.client_name}` : ""}? Dejará de abrir la rutina.`)) return;
    const res = await fetchWithAuthRetry(`/api/share-links/${link.id}`, { method: "DELETE" });
    if (!res.ok) return toast.error("No se pudo desactivar");
    setLinks((prev) => prev?.map((l) => (l.id === link.id ? { ...l, revoked_at: new Date().toISOString() } : l)) ?? null);
    toast.success("Enlace desactivado");
  }

  const active = links?.filter((l) => !l.revoked_at) ?? [];

  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Compartir ${routineTitle} con un cliente`} onClick={() => handleOpenChange(true)}>
        <Share2Icon className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Compartir con un cliente</DialogTitle>
            <DialogDescription>
              Se crea un enlace con esta rutina tal como está hoy. No necesita cuenta y los cambios posteriores a tu plan no lo modifican.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={createLink} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`title-${routineId}`}>Título que verá el cliente</Label>
              <Input id={`title-${routineId}`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={routineTitle} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`client-${routineId}`}>Nombre del cliente</Label>
              <Input id={`client-${routineId}`} value={clientName} onChange={(e) => setClientName(e.target.value)} maxLength={120} placeholder="Opcional" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`message-${routineId}`}>Indicaciones</Label>
              <Textarea id={`message-${routineId}`} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={3} placeholder="Ej: 3 veces por semana, calienta 10 min antes." />
            </div>
            <Button type="submit" disabled={creating}>
              <LinkIcon className="size-4" />
              {creating ? "Creando…" : "Crear enlace y copiar"}
            </Button>
          </form>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Enlaces activos</p>
            {links === null && <p className="text-sm text-muted-foreground">Cargando…</p>}
            {links !== null && active.length === 0 && <p className="text-sm text-muted-foreground">Todavía no compartes esta rutina.</p>}
            {active.map((link) => (
              <div key={link.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{link.client_name ?? "Sin nombre"}</p>
                    {link.title && <p className="truncate text-xs text-muted-foreground">{link.title}</p>}
                  </div>
                  <p className="shrink-0 text-xs text-muted-foreground">
                    {link.view_count === 0 ? "Sin abrir" : `Abierto ${link.view_count} ${link.view_count === 1 ? "vez" : "veces"}`}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">Creado el {format(new Date(link.created_at), "d MMM yyyy", { locale: es })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => copy(link.token)}><CopyIcon />Copiar</Button>
                  <a href={whatsappUrl(link, routineTitle)} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 items-center gap-1 rounded-lg border border-border px-2.5 text-[0.8rem] font-medium hover:bg-muted">
                    <MessageCircleIcon className="size-3.5" />WhatsApp
                  </a>
                  <Button type="button" size="sm" variant="ghost" className="ml-auto text-destructive" onClick={() => revoke(link)}>Desactivar</Button>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
