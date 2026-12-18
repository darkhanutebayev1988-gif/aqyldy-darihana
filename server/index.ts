import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { initSchema, migrateCatalogSchema } from "./db";
import { ensureCatalogReference } from "./catalog";
import { cleanupLegacyDemoDataOnce, seedIfEmpty } from "./seed";
import { apiRouter, migrateLegacyCredentials } from "./routes";

initSchema();
migrateCatalogSchema();
seedIfEmpty();
ensureCatalogReference();
cleanupLegacyDemoDataOnce();
migrateLegacyCredentials();

const app = express();
// Render runs behind a proxy: use the real client IP for login rate limiting
app.set("trust proxy", 1);
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: "10mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "syncmed-pharm", timestamp: new Date().toISOString() });
});

app.use("/api", apiRouter);

// Unknown API routes must return JSON 404, not the SPA fallback
app.all("/api/*", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Serve Vite-built frontend in production
const clientDir = path.resolve(process.cwd(), "dist", "client");
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDir, "index.html"));
  });
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`SyncMed Pharm server running on http://0.0.0.0:${PORT}`);
});
