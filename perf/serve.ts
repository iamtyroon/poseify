// The build expects to live under /poseify/, as on GitHub Pages.
// Serves the production build for strobe (strobe.json `serve`): bun perf/serve.ts <port> [<folder>].
// Without a folder it serves the first of dist, build, out and public that holds an index.html, else this
// one. A path without a file gets index.html, as a single-page app's host answers.
import { existsSync, statSync } from "node:fs"
import { join, resolve, sep } from "node:path"

const [port = "4173", folder] = process.argv.slice(2)
const root = resolve(folder ?? ["dist", "build", "out", "public"].find((d) => existsSync(join(d, "index.html"))) ?? ".")
const file = (path: string) => {
  const p = resolve(root, "." + decodeURIComponent(path))
  if (p !== root && !p.startsWith(root + sep)) return undefined
  if (existsSync(p) && statSync(p).isFile()) return p
  return existsSync(join(p, "index.html")) ? join(p, "index.html") : undefined
}

Bun.serve({
  hostname: "127.0.0.1",
  port: Number(port),
  fetch(req) {
    const path = new URL(req.url).pathname.replace(/^\/poseify(?=\/)/, "")
    const found = file(path) ?? (/\.\w+$/.test(path) ? undefined : join(root, "index.html"))
    return found && existsSync(found) ? new Response(Bun.file(found)) : new Response("not found", { status: 404 })
  },
})
console.log(`serving ${root} on http://127.0.0.1:${port}/`)
