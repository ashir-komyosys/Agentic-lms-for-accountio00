import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieChange = {
  name: string;
  value: string;
  options?: Parameters<NextResponse["cookies"]["set"]>[2];
};

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  // A local demo session does not use Supabase Auth cookies. Avoid making an
  // unnecessary network request on every page and API request in that mode.
  if (process.env.NODE_ENV !== "production" && process.env.ACCOUNTIO_BACKEND_MODE === "demo") {
    return response;
  }

  // Skip Auth network validation on Next.js background route prefetches so
  // prefetching sidebar links does not trigger parallel Supabase Auth roundtrips.
  if (
    request.headers.get("next-router-prefetch") === "1" ||
    request.headers.get("purpose") === "prefetch"
  ) {
    return response;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  try {
    const supabase = createServerClient(url, key, {
      cookieOptions: { secure: process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"), sameSite: "lax" },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieChange[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });

    // Validates the user with Supabase and refreshes expired access tokens.
    await supabase.auth.getClaims();
  } catch {
    // Keep public pages available while the Supabase Auth service is unreachable.
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
