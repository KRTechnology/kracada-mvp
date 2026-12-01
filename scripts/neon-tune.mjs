#!/usr/bin/env node
/**
 * Neon compute audit / tuning helper.
 *
 * Neon bills compute in CU-hours, which is active time multiplied by compute
 * size. On the Free plan the scale-to-zero delay is fixed at 5 minutes, so the
 * only lever available without upgrading is the compute size itself. This
 * script reports what the project is currently using and can cap the
 * autoscaling range.
 *
 * Usage:
 *   npm run db:neon:tune              # audit only
 *   npm run db:neon:tune -- --apply   # apply NEON_MIN_CU / NEON_MAX_CU
 *
 * Required env (put these in .env.local, never commit them):
 *   NEON_API_KEY      https://console.neon.tech/app/settings/api-keys
 *   NEON_PROJECT_ID   shown in the Neon console URL, e.g. "autumn-lake-30024670"
 *
 * Optional env:
 *   NEON_ENDPOINT_ID  defaults to the project's primary read-write compute
 *   NEON_MIN_CU       default 0.25
 *   NEON_MAX_CU       default 0.5
 */

import { config } from "dotenv";

config({ path: [".env.local", ".env"] });

const API_BASE = "https://console.neon.tech/api/v2";
const apiKey = process.env.NEON_API_KEY;
const projectId = process.env.NEON_PROJECT_ID;
const endpointId = process.env.NEON_ENDPOINT_ID;
const apply = process.argv.includes("--apply");
const minCu = Number(process.env.NEON_MIN_CU ?? "0.25");
const maxCu = Number(process.env.NEON_MAX_CU ?? "0.5");

if (!apiKey || !projectId) {
  console.error(
    [
      "Missing NEON_API_KEY and/or NEON_PROJECT_ID.",
      "",
      "Add them to .env.local:",
      "  NEON_API_KEY=...        # https://console.neon.tech/app/settings/api-keys",
      "  NEON_PROJECT_ID=...     # from the project URL in the Neon console",
    ].join("\n")
  );
  process.exit(1);
}

async function api(path, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(30_000),
  });

  const text = await response.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }

  if (!response.ok) {
    const message = body?.message ?? body?.raw ?? text;
    throw new Error(
      `${init.method ?? "GET"} ${path} failed (${response.status}): ${message}`
    );
  }

  return body;
}

function describeDatabaseUrl(value) {
  if (!value) return "(DATABASE_URL not set)";
  try {
    const url = new URL(value);
    const pooled = url.hostname.includes("-pooler");
    return `${url.hostname} [${pooled ? "pooled" : "direct"}]`;
  } catch {
    return "(DATABASE_URL is not a valid URL)";
  }
}

function formatCuHours(cuSeconds) {
  if (typeof cuSeconds !== "number") return null;
  return (cuSeconds / 3600).toFixed(2);
}

const projectResponse = await api(`/projects/${projectId}`);
const project = projectResponse.project ?? projectResponse;

const endpointsResponse = await api(`/projects/${projectId}/endpoints`);
const endpoints = endpointsResponse.endpoints ?? [];

const endpoint = endpointId
  ? endpoints.find((item) => item.id === endpointId)
  : endpoints.find((item) => item.type === "read_write");

if (!endpoint) {
  console.error(
    endpointId
      ? `No compute found with id ${endpointId} in project ${projectId}.`
      : `No read-write compute found in project ${projectId}.`
  );
  process.exit(1);
}

const usedCuHours = formatCuHours(project.cpu_used_sec);

console.log("Neon project");
console.log(`  name:        ${project.name} (${project.id})`);
if (usedCuHours) {
  console.log(`  compute:     ${usedCuHours} CU-hours this period`);
}
if (project.quota_reset_at) {
  console.log(`  quota reset: ${project.quota_reset_at}`);
}
console.log("");
console.log("Primary compute");
console.log(`  endpoint:    ${endpoint.id}`);
console.log(`  host:        ${endpoint.host}`);
console.log(`  state:       ${endpoint.current_state}`);
console.log(
  `  autoscaling: ${endpoint.autoscaling_limit_min_cu} - ${endpoint.autoscaling_limit_max_cu} CU`
);
console.log(
  `  suspend:     ${
    endpoint.suspend_timeout_seconds === -1
      ? "disabled (compute never suspends)"
      : `${endpoint.suspend_timeout_seconds}s (0 = plan default)`
  }`
);
console.log(`  last active: ${endpoint.last_active ?? "unknown"}`);
console.log("");
console.log("Application");
console.log(`  DATABASE_URL: ${describeDatabaseUrl(process.env.DATABASE_URL)}`);

if (!process.env.DATABASE_URL?.includes("-pooler")) {
  console.log(
    "  hint: use the pooled (-pooler) connection string for app traffic; keep the direct string for migrations."
  );
}

if (!apply) {
  console.log("");
  console.log(
    `Audit only. Re-run with -- --apply to set ${minCu} - ${maxCu} CU (override with NEON_MIN_CU / NEON_MAX_CU).`
  );
  process.exit(0);
}

const validRange =
  Number.isFinite(minCu) &&
  Number.isFinite(maxCu) &&
  minCu >= 0.25 &&
  maxCu >= minCu &&
  maxCu <= 16;

if (!validRange) {
  console.error(
    `Invalid range ${minCu} - ${maxCu} CU. Minimum is 0.25, maximum is 16, and min cannot exceed max.`
  );
  process.exit(1);
}

const updateResponse = await api(
  `/projects/${projectId}/endpoints/${endpoint.id}`,
  {
    method: "PATCH",
    body: JSON.stringify({
      endpoint: {
        autoscaling_limit_min_cu: minCu,
        autoscaling_limit_max_cu: maxCu,
      },
    }),
  }
);

const updated = updateResponse.endpoint ?? updateResponse;

console.log("");
console.log(
  `Applied: autoscaling now ${updated.autoscaling_limit_min_cu} - ${updated.autoscaling_limit_max_cu} CU.`
);
console.log(
  "Note: changing autoscaling limits restarts the compute, so in-flight connections are dropped."
);
