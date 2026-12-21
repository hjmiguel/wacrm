import { describe, it, expect, beforeEach, vi } from "vitest";
import { createHmac } from "node:crypto";

const mocks = vi.hoisted(() => ({
  rpcResult: { data: { state: "synced" }, error: null } as { data: { state: string } | null; error: unknown },
  stageReads: [] as ({ dealId: string; pipelineId: string; stageId: string; contactId: string; stageName: string } | null)[],
  dispatchSpy: vi.fn().mockResolvedValue({ dispatched: true }),
}));

vi.mock("@/lib/kiesse/native-mirror", () => ({
  mirrorConfig: () => ({ accountId: "acct-mbanji", secret: "m".repeat(40) }),
}));

vi.mock("@/lib/automations/deal-stage-events", () => ({
  dispatchDealStageChanged: mocks.dispatchSpy,
}));

vi.mock("@/lib/ai/admin-client", () => ({
  supabaseAdmin: () => {
    let currentRead: { dealId: string; pipelineId: string; stageId: string; contactId: string; stageName: string } | null = null;
    return {
      rpc: vi.fn().mockImplementation(() => Promise.resolve(mocks.rpcResult)),
      from: (table: string) => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: () => {
            if (table === "kiesse_booking_projection") {
              currentRead = mocks.stageReads.shift() ?? null;
              return Promise.resolve({ data: currentRead ? { deal_id: currentRead.dealId } : null, error: null });
            }
            if (table === "deals") {
              return Promise.resolve({
                data: currentRead
                  ? { id: currentRead.dealId, pipeline_id: currentRead.pipelineId, stage_id: currentRead.stageId, contact_id: currentRead.contactId }
                  : null,
                error: null,
              });
            }
            if (table === "pipeline_stages") {
              return Promise.resolve({ data: currentRead ? { name: currentRead.stageName } : null, error: null });
            }
            return Promise.resolve({ data: null, error: null });
          },
        };
        return chain;
      },
    };
  },
}));

import { POST } from "./route";

function signedRequest(bodyObj: Record<string, unknown>, secret: string): Request {
  const raw = JSON.stringify(bodyObj);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", secret).update("kiesse-booking-v1." + ts + ".").update(raw).digest("hex");
  return new Request("https://crm.mbanji.ao/api/kiesse/bookings/sync", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-kiesse-timestamp": ts,
      "x-kiesse-signature": sig,
    },
    body: raw,
  });
}

describe("POST /api/kiesse/bookings/sync deal_stage_changed hook", () => {
  const secret = "b".repeat(40);
  const pilot = "+244900000001";

  beforeEach(() => {
    process.env.KIESSE_BOOKING_SYNC_ENABLED = "true";
    process.env.KIESSE_BOOKING_SYNC_SECRET = secret;
    process.env.KIESSE_BOOKING_SYNC_PILOT_PHONE = pilot;
    process.env.KIESSE_BOOKING_SYNC_TEST_MODE = "false";
    process.env.KIESSE_BOOKING_SYNC_AUTOMATIONS_ENABLED = "true";
    mocks.dispatchSpy.mockClear();
    mocks.stageReads = [];
    mocks.rpcResult = { data: { state: "synced" }, error: null };
  });

  it("dispatches deal_stage_changed when sync_kiesse_booking moves a deal to a new stage", async () => {
    mocks.stageReads = [
      { dealId: "deal-1", pipelineId: "pipe-c", stageId: "st-pending", contactId: "c-1", stageName: "Aguarda confirmação do parceiro" },
      { dealId: "deal-1", pipelineId: "pipe-c", stageId: "st-approved", contactId: "c-1", stageName: "Aprovada — aguarda pagamento" },
    ];
    const req = signedRequest(
      { version: 1, booking_id: 500, role: "clientes", test_mode: false, revision: 2, phone: pilot, approval: "approved", payment: "unpaid", amount_minor: 1500000, has_reference: true },
      secret,
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.dispatchSpy).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchSpy).toHaveBeenCalledWith({
      accountId: "acct-mbanji",
      dealId: "deal-1",
      pipelineId: "pipe-c",
      fromStageId: "st-pending",
      toStageId: "st-approved",
      stageName: "Aprovada — aguarda pagamento",
      contactId: "c-1",
      bookingId: 500,
      bookingRevision: 2,
    });
  });

  it("does not dispatch in pilot mode, even with an automation flag accidentally enabled", async () => {
    process.env.KIESSE_BOOKING_SYNC_TEST_MODE = "true";
    const res = await POST(signedRequest(
      {version: 1, booking_id: 500, role: "clientes", test_mode: true, revision: 2, phone: pilot, approval: "approved", payment: "unpaid", amount_minor: 1500000, has_reference: true}, secret
    ));
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.dispatchSpy).not.toHaveBeenCalled();
  });

  it("does not dispatch non-test snapshots while the automation flag is disabled", async () => {
    process.env.KIESSE_BOOKING_SYNC_AUTOMATIONS_ENABLED = "false";
    const res = await POST(signedRequest(
      {version: 1, booking_id: 500, role: "clientes", test_mode: false, revision: 2, phone: pilot, approval: "approved", payment: "unpaid", amount_minor: 1500000, has_reference: true}, secret
    ));
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.dispatchSpy).not.toHaveBeenCalled();
  });

  it("does NOT dispatch on idempotent duplicate replay", async () => {
    mocks.rpcResult = { data: { state: "duplicate" }, error: null };
    mocks.stageReads = [
      { dealId: "deal-1", pipelineId: "pipe-c", stageId: "st-approved", contactId: "c-1", stageName: "Aprovada — aguarda pagamento" },
    ];
    const req = signedRequest(
      { version: 1, booking_id: 500, role: "clientes", test_mode: false, revision: 2, phone: pilot, approval: "approved", payment: "unpaid", amount_minor: 1500000, has_reference: true },
      secret,
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.dispatchSpy).not.toHaveBeenCalled();
  });

  it("does NOT dispatch when synced snapshot keeps the same stage", async () => {
    mocks.stageReads = [
      { dealId: "deal-1", pipelineId: "pipe-c", stageId: "st-approved", contactId: "c-1", stageName: "Aprovada — aguarda pagamento" },
      { dealId: "deal-1", pipelineId: "pipe-c", stageId: "st-approved", contactId: "c-1", stageName: "Aprovada — aguarda pagamento" },
    ];
    const req = signedRequest(
      { version: 1, booking_id: 500, role: "clientes", test_mode: false, revision: 3, phone: pilot, approval: "approved", payment: "unpaid", amount_minor: 1500000, has_reference: true },
      secret,
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.dispatchSpy).not.toHaveBeenCalled();
  });
});
