// An event's tickets sold over all its types: "76 of 120", or just the number sold when any type has no limit. null
// with no types: there's nothing to sell.
export const ticketsSold = (types: { sold: number; quantity: number | null }[]) => {
  if (types.length === 0) return null;
  const n = (of: (t: (typeof types)[number]) => number) => types.reduce((sum, t) => sum + of(t), 0).toLocaleString("en-IN");
  return types.some((t) => t.quantity === null) ? n((t) => t.sold) : `${n((t) => t.sold)} of ${n((t) => t.quantity ?? 0)}`;
};
