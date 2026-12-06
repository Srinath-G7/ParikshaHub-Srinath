import { createHmac, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { AuthUser, Role, verifyToken } from "./auth";

export function requireUser(secret: string, roles?: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.header("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    try {
      const user = verifyToken(token, secret);
      if (roles && !roles.includes(user.role)) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      (req as Request & { user: AuthUser }).user = user;
      next();
    } catch {
      res.status(401).json({ error: "unauthorized" });
    }
  };
}

export function requireInternal(req: Request, res: Response, next: NextFunction) {
  if (req.header("x-internal-token") !== process.env.INTERNAL_TOKEN) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  next();
}

export function signBody(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function verifySignature(secret: string, body: string, signature: string): boolean {
  const actual = Buffer.from(signBody(secret, body), "hex");
  const expected = Buffer.from(signature, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function userOf(req: Request): AuthUser {
  return (req as Request & { user: AuthUser }).user;
}
