// Programs the service starts (git, gh, the website scripts, Konsole…) get the
// desktop session's environment without Babuni Admin's own tokens, the game's
// admin key or a database address. SSH children use a stricter fixed list.
const PRIVATE = /^(BABUNI_\w*TOKEN|ADMIN_API_KEY|(VITE_)?DATABASE_URL|VITE_API_TOKEN)$/

export function childEnvironment(extra = {}, base = process.env) {
  return { ...Object.fromEntries(Object.entries(base).filter(([name]) => !PRIVATE.test(name))), ...extra }
}
