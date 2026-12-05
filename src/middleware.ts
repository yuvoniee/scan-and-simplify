import { NextResponse, type NextRequest } from "next/server";

/**
 * First line of defence: no session cookie → pages redirect to /login, APIs get 401.
 * The session itself is validated against the database on the server for every
 * page (app layout) and API route (getStore / requireApiNurse).
 */
const SESSION_COOKIE = "sas_session";

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/login") return NextResponse.next();
  if (request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();

  if (path.startsWith("/api/")) {
    return NextResponse.json({ ok: false, code: "UNAUTHENTICATED", message: "Please sign in." }, { status: 401 });
  }
  const to = new URL("/login", request.url);
  if (path !== "/" && path !== "/dashboard") to.searchParams.set("next", path);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
