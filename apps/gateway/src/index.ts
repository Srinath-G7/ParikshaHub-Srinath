import express from "express";
import cors from "cors";
import { createProxyMiddleware } from "http-proxy-middleware";
import { createLogger } from "@pariksha/shared";

const log = createLogger("gateway");
const app = express();
app.use(cors());

const routes = [
  ["/api/auth", process.env.APPLICATION_URL || "http://localhost:3001", "^/api"],
  ["/api/applications", process.env.APPLICATION_URL || "http://localhost:3001", "^/api"],
  ["/api/payments", process.env.APPLICATION_URL || "http://localhost:3001", "^/api"],
  ["/api/exam", process.env.EXAMINATION_URL || "http://localhost:3002", "^/api/exam"],
  ["/api/evaluation", process.env.EVALUATION_URL || "http://localhost:3003", "^/api/evaluation"],
  ["/api/results", process.env.RESULTS_URL || "http://localhost:3004", "^/api/results"],
] as const;

for (const [prefix, target, rewrite] of routes) {
  app.use(prefix, createProxyMiddleware({ target, changeOrigin: true, pathRewrite: { [rewrite]: "" } }));
}

app.get("/health", async (_req, res) => {
  const targets = [
    ["application", process.env.APPLICATION_URL || "http://localhost:3001"],
    ["examination", process.env.EXAMINATION_URL || "http://localhost:3002"],
    ["evaluation", process.env.EVALUATION_URL || "http://localhost:3003"],
    ["results", process.env.RESULTS_URL || "http://localhost:3004"],
  ];
  const checks = await Promise.all(targets.map(async ([name, url]) => {
    try {
      const response = await fetch(`${url}/health`);
      return { name, ok: response.ok };
    } catch {
      return { name, ok: false };
    }
  }));
  res.status(checks.every((check) => check.ok) ? 200 : 503).json({ ok: checks.every((check) => check.ok), checks });
});

app.listen(Number(process.env.PORT || 8080), () => log.info({ port: process.env.PORT || 8080 }, "gateway listening"));
