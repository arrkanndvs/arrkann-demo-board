import { createInternalNeonAuth } from "@neondatabase/auth";
import { BetterAuthReactAdapter } from "@neondatabase/auth/react/adapters";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;

const internalAuth = authUrl
  ? createInternalNeonAuth(authUrl, {
      adapter: BetterAuthReactAdapter(),
    })
  : null;

export const authClient = internalAuth?.adapter ?? null;

export async function getAuthJwtToken() {
  return internalAuth ? internalAuth.getJWTToken() : null;
}

export async function getStaffJwt() {
  return getAuthJwtToken();
}

export function configuredAuthUrl() {
  return authUrl ?? null;
}
