import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { queryOne, queryAll, runSql } from "./db";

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
      sessionTokenHash?: string;
    }
  }
}

export const SESSION_TTL_HOURS = 12;
export const MIN_PASSWORD_LENGTH = 8;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

/** Format: scrypt$N$r$p$<salt hex>$<hash hex>. Empty string = no password set (cannot log in). */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltHex, hashHex] = parts;
  try {
    const expected = Buffer.from(hashHex, "hex");
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p)
    });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Құпиясөз кемінде ${MIN_PASSWORD_LENGTH} таңбадан тұруы керек / Пароль должен содержать минимум ${MIN_PASSWORD_LENGTH} символов`;
  }
  if (password.length > 200) return "Құпиясөз тым ұзын / Пароль слишком длинный";
  return null;
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();
  runSql("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", hashToken(token), userId, expires);
  runSql("DELETE FROM sessions WHERE expires_at < ?", new Date().toISOString());
  return token;
}

export function revokeSession(token: string): void {
  runSql("DELETE FROM sessions WHERE token_hash = ?", hashToken(token));
}

export function revokeAllSessions(userId: number, exceptTokenHash?: string): void {
  if (exceptTokenHash) {
    runSql("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", userId, exceptTokenHash);
  } else {
    runSql("DELETE FROM sessions WHERE user_id = ?", userId);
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

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) return authHeader.slice(7).trim() || null;
  return null;
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: "Авторизация қажет / Unauthorized" });
    return;
  }
  const tokenHash = hashToken(token);
  const session = queryOne<{ user_id: number; expires_at: string }>(
    "SELECT user_id, expires_at FROM sessions WHERE token_hash = ?",
    tokenHash
  );
  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    if (session) runSql("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
    res.status(401).json({ error: "Сессия аяқталды, қайта кіріңіз / Сессия истекла, войдите снова" });
    return;
  }

  const user = loadUserById(session.user_id);
  if (!user) {
    res.status(401).json({ error: "Пайдаланушы табылмады / User not found" });
    return;
  }

  if (!user.is_active) {
    runSql("DELETE FROM sessions WHERE user_id = ?", user.id);
    res.status(403).json({ error: "Аккаунт бұғатталған / Account is blocked" });
    return;
  }

  req.user = user;
  req.sessionTokenHash = tokenHash;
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
    case "clinic_leadership":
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
  if (actor.role === "clinic_admin" || actor.role === "clinic_leadership") return target.clinic_id === actor.clinic_id;
  return false;
}

// ---------------- BRUTE-FORCE LOGIN RATE LIMITING ----------------
// Per (login, IP): after 5 failed attempts within 15 minutes, block for 15 minutes.

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

function attemptKey(login: string, ip: string): string {
  return crypto.createHash("sha256").update(`${login.trim().toLowerCase()}|${ip}`).digest("hex");
}

export function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

/** Returns remaining lock seconds if blocked, otherwise 0. */
export function loginLockRemainingSec(login: string, ip: string): number {
  const row = queryOne<{ failures: number; first_failed_at: number; locked_until: number | null }>(
    "SELECT failures, first_failed_at, locked_until FROM login_attempts WHERE key = ?",
    attemptKey(login, ip)
  );
  if (!row) return 0;
  const now = Date.now();
  if (row.locked_until && row.locked_until > now) return Math.ceil((row.locked_until - now) / 1000);
  return 0;
}

/** Records a failed attempt. Returns true if this failure triggered a lock. */
export function recordLoginFailure(login: string, ip: string): boolean {
  const key = attemptKey(login, ip);
  const now = Date.now();
  const row = queryOne<{ failures: number; first_failed_at: number; locked_until: number | null }>(
    "SELECT failures, first_failed_at, locked_until FROM login_attempts WHERE key = ?",
    key
  );
  if (!row || now - row.first_failed_at > LOGIN_WINDOW_MS || (row.locked_until !== null && row.locked_until <= now)) {
    runSql(
      `INSERT INTO login_attempts (key, failures, first_failed_at, locked_until) VALUES (?, 1, ?, NULL)
       ON CONFLICT(key) DO UPDATE SET failures = 1, first_failed_at = excluded.first_failed_at, locked_until = NULL`,
      key,
      now
    );
    return false;
  }
  const failures = row.failures + 1;
  const lockedUntil = failures >= LOGIN_MAX_FAILURES ? now + LOGIN_LOCK_MS : null;
  runSql("UPDATE login_attempts SET failures = ?, locked_until = ? WHERE key = ?", failures, lockedUntil, key);
  return lockedUntil !== null;
}

export function clearLoginFailures(login: string, ip: string): void {
  runSql("DELETE FROM login_attempts WHERE key = ?", attemptKey(login, ip));
}
