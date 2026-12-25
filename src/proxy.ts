import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/tokens";
import { PIN_COOKIE, pinPass, previewPin } from "@/lib/preview-pin";

// Pages that do not need a session.
const PUBLIC = /^\/(login|team-login|setup|privacy)(\/|$)/;

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const pin = previewPin();
  if (pin && path !== "/preview-lock" && request.cookies.get(PIN_COOKIE)?.value !== pinPass(pin)) {
    return NextResponse.redirect(new URL("/preview-lock", request.url));
  }
  // Optimistic check only: sends visitors without a session cookie to the login
  // page. Real session validation happens on the server for every page and action.
  if (path !== "/preview-lock" && !PUBLIC.test(path) && !request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/health|api/cron|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
