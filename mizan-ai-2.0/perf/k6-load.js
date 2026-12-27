import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export const options = {
  scenarios: {
    normal_load: {
      executor: "constant-vus",
      vus: 10,
      duration: "30s",
      exec: "normalBrowse",
    },
    spike_test: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "10s", target: 40 },
        { duration: "15s", target: 40 },
        { duration: "5s", target: 0 },
      ],
      startTime: "35s",
      exec: "normalBrowse",
    },
    rate_limit_verification: {
      executor: "shared-iterations",
      vus: 5,
      iterations: 25,
      startTime: "70s",
      exec: "verifySignInRateLimit",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<1500", "p(99)<3000"],
    http_req_failed: ["rate<0.05"],
  },
};

export function normalBrowse() {
  const r1 = http.get(`${BASE_URL}/`);
  check(r1, { "home 200": (r) => r.status === 200 });

  const r2 = http.get(`${BASE_URL}/api/foods?q=chicken&limit=10`);
  check(r2, { "foods 200 or 429": (r) => r.status === 200 || r.status === 429 });

  const r3 = http.get(`${BASE_URL}/api/dashboard`);
  check(r3, { "dashboard 200": (r) => r.status === 200 });
  sleep(0.5);
}

export function verifySignInRateLimit() {
  const res = http.post(
    `${BASE_URL}/api/auth/sign-in`,
    JSON.stringify({ email: "ratelimit_test@example.com", password: "WrongPassword123" }),
    { headers: { "Content-Type": "application/json", Origin: BASE_URL } }
  );
  check(res, {
    "sign-in rejects invalid or rate limits": (r) => r.status === 401 || r.status === 429,
  });
}
