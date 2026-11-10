interface LoadTarget {
  set_index: number;
  target_weight_kg: number | null;
}

export function targetLoadLabel(targets: readonly LoadTarget[]): string {
  const sets = [...targets].sort((a, b) => a.set_index - b.set_index);
  if (!sets.length || sets.every((set) => set.target_weight_kg == null)) {
    return "Sin carga programada";
  }
  if (sets.every((set) => set.target_weight_kg === sets[0].target_weight_kg)) {
    return `${sets[0].target_weight_kg} kg`;
  }
  return sets.map((set) => `S${set.set_index + 1}: ${set.target_weight_kg == null ? "sin carga programada" : `${set.target_weight_kg} kg`}`).join(" · ");
}
