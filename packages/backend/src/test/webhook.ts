export function parseCallbackUrl(url: string): { id: string; token: string } {
  const parsed = new URL(url);
  const id = parsed.pathname.split("/").filter(Boolean).pop();
  const token = parsed.searchParams.get("token");
  if (!id || !token) {
    throw new Error("Callback URL missing id or token");
  }
  return { id, token };
}
