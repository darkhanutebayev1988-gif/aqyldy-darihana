// Local Pseudonymization Vault — NEVER sends FIO or IIN to the server!
// Maps normalized (FIO + IIN prefix) -> random non-reversible code (e.g., AT4-7K2M9)
// Stored ONLY in browser localStorage, with Web Crypto AES-GCM encrypted USB backup/restore.

const VAULT_STORAGE_KEY = "aqyldy_local_patient_vault_v1";
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // unambiguous characters

export interface VaultEntry {
  code: string;
  fio: string;
  iinPrefix: string;
  createdAt: string;
}

export interface LocalVaultMap {
  [identityKey: string]: VaultEntry;
}

function normalizeIdentityKey(fio: string, iin: string): string {
  const cleanFio = fio.trim().toLowerCase().replace(/\s+/g, " ");
  const cleanIin = iin.trim().replace(/[^0-9]/g, "").slice(0, 6);
  return `${cleanFio}|${cleanIin}`;
}

function generateRandomCode(clinicPrefix = "AT4"): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return `${clinicPrefix.toUpperCase()}-${suffix}`;
}

export function loadLocalVault(): LocalVaultMap {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as LocalVaultMap;
  } catch {
    return {};
  }
}

export function saveLocalVault(vault: LocalVaultMap): void {
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
}

export function getVaultCount(): number {
  return Object.keys(loadLocalVault()).length;
}

export function pseudonymizePatient(
  fio: string,
  iin: string,
  clinicPrefix = "AT4"
): { code: string; isNew: boolean } {
  const vault = loadLocalVault();
  const key = normalizeIdentityKey(fio, iin);
  if (vault[key]) {
    return { code: vault[key].code, isNew: false };
  }
  const existingCodes = new Set(Object.values(vault).map((v) => v.code));
  let code = generateRandomCode(clinicPrefix);
  while (existingCodes.has(code)) {
    code = generateRandomCode(clinicPrefix);
  }
  vault[key] = {
    code,
    fio: fio.trim(),
    iinPrefix: iin.trim().slice(0, 6),
    createdAt: new Date().toISOString()
  };
  saveLocalVault(vault);
  return { code, isNew: true };
}

export function lookupLocalPatientByCode(code: string): VaultEntry | undefined {
  const vault = loadLocalVault();
  return Object.values(vault).find((v) => v.code === code);
}

// -------- Web Crypto AES-GCM Encrypted USB Backup & Restore --------

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 120000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportEncryptedVaultBackup(passphrase: string): Promise<string> {
  const vault = loadLocalVault();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const plainBytes = new TextEncoder().encode(JSON.stringify(vault));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plainBytes);
  const payload = {
    format: "aqyldy-vault-aes-gcm-v1",
    createdAt: new Date().toISOString(),
    count: Object.keys(vault).length,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuf))
  };
  return JSON.stringify(payload, null, 2);
}

export async function importEncryptedVaultBackup(jsonText: string, passphrase: string): Promise<number> {
  const parsed = JSON.parse(jsonText);
  if (parsed.format !== "aqyldy-vault-aes-gcm-v1") {
    throw new Error("Жарамсыз резервтік файл форматы / Неверный формат файла");
  }
  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const ciphertext = fromBase64(parsed.ciphertext);
  const key = await deriveAesKey(passphrase, salt);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, ciphertext as BufferSource);
  const restored = JSON.parse(new TextDecoder().decode(plainBuf)) as LocalVaultMap;
  const current = loadLocalVault();
  const merged = { ...current, ...restored };
  saveLocalVault(merged);
  return Object.keys(restored).length;
}
