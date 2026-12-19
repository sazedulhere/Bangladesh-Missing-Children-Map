import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(32),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default("./storage/uploads"),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(5_242_880),
  TURNSTILE_SECRET_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional().default(""),
  OTP_DELIVERY_MODE: z.enum(["console", "smtp"]).default("console"),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional().default("admin@bdchildmap.org"),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(8).optional().default("ChangeMeAdmin!2026"),
});

let cachedEnv: z.infer<typeof envSchema> | null = null;

export function getEnv() {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    STORAGE_DRIVER: process.env.STORAGE_DRIVER ?? "local",
    LOCAL_STORAGE_DIR: process.env.LOCAL_STORAGE_DIR ?? "./storage/uploads",
    MAX_UPLOAD_BYTES: process.env.MAX_UPLOAD_BYTES ?? 5_242_880,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY ?? "",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "",
    OTP_DELIVERY_MODE: process.env.OTP_DELIVERY_MODE ?? "console",
    BOOTSTRAP_ADMIN_EMAIL: process.env.BOOTSTRAP_ADMIN_EMAIL ?? "admin@bdchildmap.org",
    BOOTSTRAP_ADMIN_PASSWORD: process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "ChangeMeAdmin!2026",
  });

  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}
