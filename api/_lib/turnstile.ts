// Server side of the Cloudflare Turnstile check (see src/turnstile.tsx).
// Off when TURNSTILE_SECRET_KEY isn't set, so local development keeps working.

export const turnstileEnabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());

export async function verifyHuman(token: string | undefined): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (!token) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error("turnstile check failed", error);
    return false;
  }
}
