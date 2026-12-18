import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { initSchema } from "./db";
import { seedIfEmpty } from "./seed";
import { apiRouter } from "./routes";

initSchema();
seedIfEmpty();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: "10mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "aqyldy-darihana", timestamp: new Date().toISOString() });
});

app.use("/api", apiRouter);

// Serve Vite-built frontend in production
const clientDir = path.resolve(process.cwd(), "dist", "client");
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDir, "index.html"));
  });
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Ақылды дәріхана server running on http://0.0.0.0:${PORT}`);
});
