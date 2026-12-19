import { getEnv } from "@/server/config/env";

export interface CaptchaVerificationResult {
  ok: boolean;
  mode: "turnstile" | "dev-human-check";
  error?: string;
}

/**
 * Verifies Cloudflare Turnstile token when configured.
 * In local development without TURNSTILE_SECRET_KEY, validates an explicit
 * client-side interactive confirmation token ("dev-human-confirmed") or math challenge.
 */
export async function verifyHumanChallenge(
  token: string | undefined | null,
  remoteIp?: string
): Promise<CaptchaVerificationResult> {
  const env = getEnv();
  if (!env.TURNSTILE_SECRET_KEY) {
    if (!token || !token.startsWith("dev-check:")) {
      return {
        ok: false,
        mode: "dev-human-check",
        error: "Please complete the anti-spam verification check.",
      };
    }
    return { ok: true, mode: "dev-human-check" };
  }

  if (!token) {
    return {
      ok: false,
      mode: "turnstile",
      error: "CAPTCHA verification token is required.",
    };
  }

  const formData = new URLSearchParams();
  formData.set("secret", env.TURNSTILE_SECRET_KEY);
  formData.set("response", token);
  if (remoteIp) formData.set("remoteip", remoteIp);

  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: formData,
    }
  );

  if (!response.ok) {
    return {
      ok: false,
      mode: "turnstile",
      error: "CAPTCHA verification service unavailable.",
    };
  }

  const payload = (await response.json()) as { success?: boolean };
  if (!payload.success) {
    return {
      ok: false,
      mode: "turnstile",
      error: "CAPTCHA verification failed. Please retry.",
    };
  }

  return { ok: true, mode: "turnstile" };
}
