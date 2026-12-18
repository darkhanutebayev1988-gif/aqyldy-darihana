import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { queryOne, queryAll } from "./db";

export type UserRole =
  | "republic_admin"
  | "oblast_admin"
  | "city_admin"
  | "clinic_leadership"
  | "clinic_admin"
  | "pharmacist"
  | "doctor";

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  oblast_id: number | null;
  city_id: number | null;
  clinic_id: number | null;
  specialty: string | null;
  is_active: number;
  oblast_name_kk?: string;
  city_name_kk?: string;
  clinic_name_kk?: string;
  clinic_code?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const TOKEN_SECRET = process.env.AUTH_SECRET || "aqyldy-darihana-dlo-pilot-2026";

export function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password + ":aqyldy2026").digest("hex");
}

export function signToken(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof parsed.uid === "number" ? parsed.uid : null;
  } catch {
    return null;
  }
}

export function loadUserById(userId: number): AuthUser | undefined {
  return queryOne<AuthUser>(
    `SELECT u.id, u.username, u.full_name, u.role, u.oblast_id, u.city_id, u.clinic_id,
            u.specialty, u.is_active,
            o.name_kk AS oblast_name_kk, c.name_kk AS city_name_kk,
            cl.name_kk AS clinic_name_kk, cl.code AS clinic_code
     FROM users u
     LEFT JOIN oblasts o ON o.id = u.oblast_id
     LEFT JOIN cities c ON c.id = u.city_id
     LEFT JOIN clinics cl ON cl.id = u.clinic_id
     WHERE u.id = ?`,
    userId
  );
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const demoUserIdHeader = req.headers["x-demo-user-id"];

  let userId: number | null = null;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    userId = verifyToken(authHeader.slice(7));
  } else if (demoUserIdHeader && !Number.isNaN(Number(demoUserIdHeader))) {
    userId = Number(demoUserIdHeader);
  }

  if (!userId) {
    res.status(401).json({ error: "Авторизация қажет / Unauthorized" });
    return;
  }

  const user = loadUserById(userId);
  if (!user) {
    res.status(401).json({ error: "Пайдаланушы табылмады / User not found" });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ error: "Аккаунт бұғатталған / Account is blocked" });
    return;
  }

  req.user = user;
  next();
}

export function getAccessibleClinicIds(user: AuthUser): number[] {
  if (user.role === "republic_admin") {
    return queryAll<{ id: number }>("SELECT id FROM clinics ORDER BY id").map((r) => r.id);
  }
  if (user.role === "oblast_admin" && user.oblast_id) {
    return queryAll<{ id: number }>("SELECT id FROM clinics WHERE oblast_id = ? ORDER BY id", user.oblast_id).map((r) => r.id);
  }
  if (user.role === "city_admin" && user.city_id) {
    return queryAll<{ id: number }>("SELECT id FROM clinics WHERE city_id = ? ORDER BY id", user.city_id).map((r) => r.id);
  }
  if (user.clinic_id) {
    return [user.clinic_id];
  }
  return [];
}

export function getCreatableRoles(role: UserRole): UserRole[] {
  switch (role) {
    case "republic_admin":
      return ["oblast_admin", "city_admin", "clinic_leadership", "clinic_admin"];
    case "oblast_admin":
      return ["city_admin", "clinic_leadership", "clinic_admin"];
    case "city_admin":
      return ["clinic_leadership", "clinic_admin"];
    case "clinic_admin":
      return ["pharmacist", "doctor"];
    default:
      return [];
  }
}

export function canManageUser(actor: AuthUser, target: AuthUser): boolean {
  if (actor.id === target.id) return false;
  const creatable = getCreatableRoles(actor.role);
  if (!creatable.includes(target.role)) return false;

  if (actor.role === "republic_admin") return true;
  if (actor.role === "oblast_admin") return target.oblast_id === actor.oblast_id;
  if (actor.role === "city_admin") return target.city_id === actor.city_id;
  if (actor.role === "clinic_admin") return target.clinic_id === actor.clinic_id;
  return false;
}
