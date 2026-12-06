import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import jwt from "jsonwebtoken";

export type Role =
  | "candidate"
  | "board_admin"
  | "finance"
  | "scanner"
  | "expert"
  | "reviewer"
  | "department";

export type AuthUser = {
  id: string;
  email: string;
  role: Role;
  name: string;
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const actual = scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function signToken(user: AuthUser, secret: string): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, name: user.name },
    secret,
    { expiresIn: "12h" },
  );
}

export function verifyToken(token: string, secret: string): AuthUser {
  const payload = jwt.verify(token, secret) as jwt.JwtPayload;
  if (!payload.sub || !payload.email || !payload.role || !payload.name) {
    throw new Error("invalid token");
  }
  return {
    id: String(payload.sub),
    email: String(payload.email),
    role: payload.role as Role,
    name: String(payload.name),
  };
}
