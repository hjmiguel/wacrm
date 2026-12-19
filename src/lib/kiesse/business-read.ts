/**
 * Kiesse Phase 1: server-side, read-only business transport.
 * Not registered with agents, flows, automations or the inbox yet.
 * The caller MUST derive contact and phoneNumberId from a verified inbound
 * conversation and check workspace membership; never accept them from AI text.
 * No Meta calls, no retries, no payment or reservation mutations.
 */
import { createHmac, randomBytes } from "node:crypto";

type Args = Record<string, string | number>;
type Operation =
  | "health"
  | "partner.auth_status"
  | "partner.bookings.list"
  | "partner.bookings.get"
  | "partner.bookings.decision_preview"
  | "partner.properties.list"
  | "partner.earnings";

const OPERATIONS = new Set<Operation>([
  "health",
  "partner.auth_status",
  "partner.bookings.list",
  "partner.bookings.get",
  "partner.bookings.decision_preview",
  "partner.properties.list",
  "partner.earnings",
]);

type Input = {
  phoneNumberId: string;
  phone: string;
  operation: Operation;
  args: Args;
};

type Result =
  | { ok: true; result: Record<string, unknown> }
  | { ok: false; reason: "disabled" | "not_allowed" | "authentication_required" | "unavailable" };

export async function readKiesseBusiness(input: Input): Promise<Result> {
  if (process.env.KIESSE_CRM_BUSINESS_ENABLED !== "true") {
    return { ok: false, reason: "disabled" };
  }
  const secret = process.env.KIESSE_CRM_BUSINESS_SECRET ?? "";
  const channel = process.env.KIESSE_CRM_BUSINESS_PARTNER_PHONE_NUMBER_ID ?? "";
  const pilot = process.env.KIESSE_CRM_BUSINESS_PILOT_PHONE ?? "";
  if (
    secret.length < 32 ||
    !/^[0-9]{5,32}$/.test(channel) ||
    !/^\+2449[0-9]{8}$/.test(pilot) ||
    input.phoneNumberId !== channel ||
    input.phone !== pilot ||
    !OPERATIONS.has(input.operation)
  ) {
    return { ok: false, reason: "not_allowed" };
  }

  const requestId = randomBytes(16).toString("hex");
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const body = JSON.stringify({
    version: 1,
    request_id: requestId,
    phone_number_id: channel,
    phone: pilot,
    operation: input.operation,
    args: Object.keys(input.args).length === 0 ? [] : input.args,
  });
  const signature = createHmac("sha256", secret)
    .update("kiesse-business-v1." + timestamp + "." + body)
    .digest("hex");

  try {
    const response = await fetch("https://mbanji.ao/api/kiesse/crm/business/read", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Kiesse-Timestamp": timestamp,
        "X-Kiesse-Signature": signature,
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const data = await response.json();
    if (response.status === 403 && data?.error === "authentication_required") {
      return { ok: false, reason: "authentication_required" };
    }
    if (
      !response.ok ||
      data?.version !== 1 ||
      data?.request_id !== requestId ||
      typeof data?.result !== "object" ||
      data.result === null ||
      Array.isArray(data.result)
    ) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, result: data.result };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
