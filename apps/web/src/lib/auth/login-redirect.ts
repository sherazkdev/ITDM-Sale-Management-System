const loginOrigin = "https://itdms.invalid";

export function loginRedirectPath(value: string | null): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/dashboard";
  }

  const destination = new URL(value, loginOrigin);
  const { pathname } = destination;
  if (
    destination.origin !== loginOrigin ||
    pathname.startsWith("//") ||
    /^\/(?:login|api)(?:\/|$)/i.test(pathname)
  ) {
    return "/dashboard";
  }

  return pathname;
}
