import { NextResponse, type NextRequest } from "next/server";
import { getServerApiOrigin, getSessionCookieName } from "@/lib/api/server-origin";
import { validateMiddlewareSession } from "@/lib/auth/middleware-session";
import { loginRedirectPath } from "@/lib/auth/login-redirect";

const PUBLIC_PATHS = ["/login"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function secureLoginResponse(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

function redirectWithinApp(url: URL, status: 303 | 307): NextResponse {
  return secureLoginResponse(NextResponse.redirect(url, status));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/v1") || pathname.startsWith("/_next") || pathname === "/favicon.ico") {
    return NextResponse.next();
  }

  const isLogin = isPublicPath(pathname);
  if (isLogin) {
    const clean = new URL("/login", request.url);
    const redirect = request.nextUrl.searchParams.get("redirect");
    const reason = request.nextUrl.searchParams.get("reason");
    if (redirect !== null) clean.searchParams.set("redirect", loginRedirectPath(redirect));
    if (reason === "api_unavailable" || reason === "session_expired") {
      clean.searchParams.set("reason", reason);
    }
    if (request.method === "POST" || clean.search !== request.nextUrl.search) {
      return redirectWithinApp(clean, 303);
    }
  }

  const origin = getServerApiOrigin();
  const session = await validateMiddlewareSession({
    cookieHeader: request.headers.get("cookie"),
    fetchMe: (cookieHeader) =>
      fetch(`${origin}/api/v1/auth/me`, {
        headers: { cookie: cookieHeader },
        cache: "no-store",
      }),
  });

  if (isLogin) {
    if (session === "authenticated") {
      return redirectWithinApp(new URL("/dashboard", request.url), 307);
    }
    return secureLoginResponse(NextResponse.next());
  }

  if (session === "authenticated") {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("redirect", loginRedirectPath(pathname));
  if (session === "api_unavailable") {
    loginUrl.searchParams.set("reason", "api_unavailable");
  } else if (request.cookies.has(getSessionCookieName())) {
    loginUrl.searchParams.set("reason", "session_expired");
  }
  return redirectWithinApp(loginUrl, 307);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api|favicon.ico).*)"],
};
