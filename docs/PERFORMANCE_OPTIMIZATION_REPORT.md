# V3 performance findings

[Baseline and method](PERFORMANCE_BASELINE.md)

| Measure | Prior local | First V3 local build |
| --- | --- | --- |
| Decoded JS per public page | 780,950 bytes | 742,964 bytes |
| Landing LCP samples | 1556 / 232 / 240 ms | 3676 / 364 / 420 ms |
| Sign-in LCP samples | 208 / 184 / 152 ms | 364 / 220 / 188 ms |
| Registration LCP samples | 168 / 244 / 228 ms | 1364 / 224 / 132 ms |
| CLS, observed on all three routes | 0 | 0 |

Removing the global chat panel and unused root query context reduced decoded JS by 37,986 bytes in this run, about 4.9%. These trials were on one machine and the V3 run shared resources with tests and builds. LCP did not improve in this run. The first local landing exceeded the 2.5-second target. Run controlled interleaved samples and a deployment preview comparison before treating latency changes as release evidence.

Authorization reads for role assignments, memberships and individual overrides now run concurrently after profile verification. Organization rules still wait for membership. The user-directory membership check runs once per Admin page rather than once per listed user. Sidebar links no longer eagerly prefetch many protected pages. These changes reduce sequential operations and request fan-out. Authenticated latency and query execution plans have not yet been measured.

Field INP, Lighthouse scores, peak load, production region effects and mobile network performance remain unmeasured. No database index or hosting region change was needed for this slice.
