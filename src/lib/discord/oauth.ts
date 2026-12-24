// Discord account linking (OAuth2, identify scope only). The state value is a random token kept in an httpOnly cookie,
// so a callback can only finish a flow that this browser started.
export const STATE_COOKIE = "iels_discord_oauth_state";

export function redirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/discord/oauth/callback`;
}

export function settingsUrl(request: Request, status: string): URL {
  const url = new URL("/dashboard/settings", request.url);
  url.searchParams.set("discord", status);
  url.hash = "discord";
  return url;
}
