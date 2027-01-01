// Types for the TypeScript callers in vite/.
export type ActionFacts = Record<string, string | number | boolean | null | undefined>
export function recordAction(
  action: string,
  target: string,
  result: { ok: boolean; code?: string },
  extra?: ActionFacts,
): Promise<boolean>
