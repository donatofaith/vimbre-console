/** Restrict Console API CORS to owned production hosts and this Vercel project. */
const ownedOrigins = new Set([
 'https://admin.vimbre.com',
 'https://vimbre-console.vercel.app',
 'https://vimbre-console-donato-faiths-projects.vercel.app',
 'http://localhost:5173',
 'http://127.0.0.1:5173',
])
/** Dynamic Vercel deployment hosts belong to the exact Console project/team, not all vercel.app sites. */
const consolePreview = /^https:\/\/vimbre-console-[a-z0-9-]{6,90}-donato-faiths-projects\.vercel\.app$/
export function isConsoleOriginAllowed(origin: string | null, extraAllowedOrigin: string | null = null): boolean {
 return origin === null || ownedOrigins.has(origin) || (Boolean(extraAllowedOrigin) && origin === extraAllowedOrigin) || consolePreview.test(origin)
}
