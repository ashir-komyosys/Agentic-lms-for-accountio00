# V3 performance baseline

Headless Edge at 1366 × 844 on the Windows development machine. Three navigations per route, with a fresh browser context for each route and two subsequent navigations in that context. Timings are laboratory observations in milliseconds. The first navigation uses a cold browser cache. Vercel function cold starts were not isolated.

| Route | Hosted TTFB | Hosted LCP | Prior local LCP | Prior local JS |
| --- | --- | --- | --- | --- |
| Landing | 540 / 106 / 101 | 3364 / 364 / 356 | 1556 / 232 / 240 | 780,950 bytes |
| Sign-in | 334 / 102 / 113 | 1196 / 268 / 236 | 208 / 184 / 152 | 780,950 bytes |
| Registration | 342 / 103 / 110 | 1280 / 264 / 256 | 168 / 244 / 228 | 780,950 bytes |
| Health endpoint | 348 / 112 / 108 | — | — | — |
| Public institutions | 316 / 101 / 115 | — | — | — |

The prior and V3 local builds use production Next.js and loopback services. JavaScript is the sum of decoded resource sizes, with redirects and server-prefetch resources outside that metric. All three public routes had CLS 0 in these samples. Hosted initial FCP was 3312 ms on landing, 1196 ms on sign-in and 1280 ms on registration. No field INP or Lighthouse score was measured.

Initial investigation identified a global client chat panel and unused QueryProvider, three independent sequential authorization reads, an account directory with a membership query per Admin result, and automatic prefetch of workspace links. The measurements show high first-load variability. Query execution plans, authenticated timing under production load, device throttling, and field metrics remain separate measurements.
