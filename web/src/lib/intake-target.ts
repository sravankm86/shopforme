/** Explicit identity never silently falls back to a different person. */
export function resolveIntakeTarget<T extends { id: string; userKey: string; isActive: boolean }>(
  members: T[], userId?: string, userKey?: string,
): T | undefined {
  const active = members.filter(m => m.isActive);
  if (userId || userKey) {
    return active.find(m => (!userId || m.id === userId)
      && (!userKey || m.userKey.toLowerCase() === userKey.toLowerCase()));
  }
  return active.length === 1 ? active[0] : undefined;
}
