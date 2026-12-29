// A tiny local server for trying the app: npm start, then open http://localhost:8080/
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "docs"), port = +process.env.PORT || 8080;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
http.createServer((req, res) => {
  let name; try { name = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { name = "/"; }
  const file = path.join(root, name.endsWith("/") ? name + "index.html" : name);
  if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
  fs.readFile(file, (err, data) => err ? res.writeHead(404).end("Not found") : res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" }).end(data));
}).listen(port, "localhost", () => console.log(`Waypoint is at http://localhost:${port}/`));
