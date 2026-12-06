const express = require("express");
const path = require("path");
const { createProxyMiddleware } = require("http-proxy-middleware");

const app = express();
app.use("/api", createProxyMiddleware({
  target: process.env.GATEWAY_URL || "http://gateway:8080",
  changeOrigin: true,
}));
app.use(express.static(path.join(__dirname, "dist")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "dist/index.html")));
app.listen(Number(process.env.PORT || 5173), () => console.log("web listening"));
