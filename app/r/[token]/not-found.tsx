export default function SharedRoutineNotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <h1 className="font-heading text-xl font-semibold">Este enlace ya no está disponible</h1>
      <p className="text-sm text-muted-foreground">Puede que la rutina se haya actualizado. Pide el enlace nuevo a quien te la envió.</p>
    </main>
  );
}
