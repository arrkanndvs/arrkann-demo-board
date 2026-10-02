import { createInternalNeonAuth } from "@neondatabase/auth";
import { BetterAuthReactAdapter } from "@neondatabase/auth/react/adapters";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;

const neonAuth = authUrl
  ? createInternalNeonAuth(authUrl, { adapter: BetterAuthReactAdapter() })
  : null;

export const authClient = neonAuth?.adapter ?? null;

export async function getStaffJwt() {
  return neonAuth ? neonAuth.getJWTToken() : null;
}

export function configuredAuthUrl() {
  return authUrl ?? null;
}
