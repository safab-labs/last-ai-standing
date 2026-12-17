const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { castAction, getPublicView } = require("./engine");

const PORT = Number(process.env.PORT) || 3001;
const PUBLIC_DIR = path.join(__dirname, "public");

function parseCookies(cookieHeader = "") {
  const out = {};
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

function getOrCreateVoterKey(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let voterId = cookies.las_voter || req.headers["x-voter-id"];
  if (!voterId) {
    voterId = crypto.randomBytes(12).toString("hex");
    res.setHeader(
      "Set-Cookie",
      `las_voter=${voterId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
    );
  }
  return String(voterId);
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

function createAppServer() {
  return http.createServer(async (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];

    if (req.method === "GET" && urlPath === "/api/health") {
      return sendJson(res, 200, { status: "ok" });
    }

    if (req.method === "GET" && urlPath === "/api/state") {
      const voterKey = getOrCreateVoterKey(req, res);
      return sendJson(res, 200, getPublicView(voterKey));
    }

    if (req.method === "POST" && urlPath === "/api/vote") {
      const voterKey = getOrCreateVoterKey(req, res);
      try {
        const body = await readJsonBody(req);
        if (!body.targetId) {
          return sendJson(res, 400, { error: "targetId is required." });
        }
        const action = body.action === "shield" ? "shield" : "eliminate";
        const result = castAction({
          voterKey,
          targetId: String(body.targetId),
          action,
        });
        const view = getPublicView(voterKey);
        if (!result.ok) {
          return sendJson(res, result.status, { error: result.error, view });
        }
        return sendJson(res, 200, { ok: true, view });
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    }

    if (req.method === "GET" && (urlPath === "/" || urlPath === "/index.html")) {
      const filePath = path.join(PUBLIC_DIR, "index.html");
      fs.readFile(filePath, "utf8", (err, html) => {
        if (err) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          return res.end("Failed to load UI.");
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(html);
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
  });
}

if (require.main === module) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`Last AI Standing v2 running at http://localhost:${PORT}`);
  });
}

module.exports = { createAppServer };
