import { describe, it, expect, beforeEach, vi } from "vitest";
import type { Automation } from "@/types";
import { validateTriggerForActivation } from "./validate";
import { isKnownTrigger, triggerMeta } from "./trigger-meta";
import { buildDealStageDedupeKey, dispatchDealStageChanged } from "./deal-stage-events";

const h = vi.hoisted(() => ({
  state: {
    owned: { id: "contact-1" } as { id: string } | null,
    automations: [] as Record<string, unknown>[],
    steps: [] as Record<string, unknown>[],
    logs: [] as Record<string, unknown>[],
  },
}));

vi.mock("./admin-client", () => {
  const { state } = h;
  type Filter = [string, string, unknown];
  function matches(row: Record<string, unknown>, filters: Filter[]) {
    return filters.every(([op, k, v]) => {
      const cell = row[k] ?? null;
      if (op === "eq") return cell === v;
      if (op === "is") return cell === v;
      return true;
    });
  }
  function makeChain(table: string) {
    let type = "select";
    let payload: unknown = null;
    const filters: Filter[] = [];
    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: (p: unknown) => { type = "insert"; payload = p; return chain; },
      update: (p: unknown) => { type = "update"; payload = p; return chain; },
      eq: (k: string, v: unknown) => { filters.push(["eq", k, v]); return chain; },
      is: (k: string, v: unknown) => { filters.push(["is", k, v]); return chain; },
      order: () => chain,
      limit: () => chain,
      single: () => Promise.resolve(resolve(true)),
      maybeSingle: () => Promise.resolve(resolve(true)),
      then: (res: (v: unknown) => void, rej?: (e: unknown) => void) =>
        Promise.resolve(resolve(false)).then(res, rej),
    };
    function resolve(single: boolean) {
      if (table === "contacts") return { data: state.owned, error: null };
      if (table === "automations") {
        if (type === "update") return { data: null, error: null };
        const rows = state.automations.filter((r) => matches(r, filters));
        return { data: single ? rows[0] ?? null : rows, error: null };
      }
      if (table === "automation_steps") {
        const rows = state.steps.filter((r) => matches(r, filters));
        return { data: single ? rows[0] ?? null : rows, error: null };
      }
      if (table === "automation_logs") {
        if (type === "insert") {
          const row = { id: `log-${state.logs.length + 1}`, ...(payload as Record<string, unknown>) };
          state.logs.push(row);
          return { data: row, error: null };
        }
        if (type === "update") return { data: null, error: null };
        const rows = state.logs.filter((r) => matches(r, filters));
        return { data: single ? rows[0] ?? null : rows, error: null };
      }
      return { data: single ? null : [], error: null };
    }
    return chain;
  }
  return {
    supabaseAdmin: () => ({ from: (table: string) => makeChain(table) }),
  };
});

import { triggerMatches, runAutomationsForTrigger } from "./engine";

function makeAuto(overrides: Partial<Automation> = {}): Automation {
  return {
    id: "auto-1",
    account_id: "acct-1",
    user_id: "user-1",
    name: "Kiesse Stage Auto",
    trigger_type: "deal_stage_changed",
    trigger_config: {},
    is_active: true,
    execution_count: 0,
    created_at: "2026-12-20T00:00:00Z",
    updated_at: "2026-12-20T00:00:00Z",
    ...overrides,
  };
}

describe("deal_stage_changed trigger validation & metadata", () => {
  it("registers deal_stage_changed as a known trigger with pill styling", () => {
    expect(isKnownTrigger("deal_stage_changed")).toBe(true);
    expect(triggerMeta("deal_stage_changed").pillClass).toContain("emerald");
  });

  it("accepts empty or optional pipeline/stage filters", () => {
    expect(validateTriggerForActivation("deal_stage_changed", {})).toEqual([]);
    expect(
      validateTriggerForActivation("deal_stage_changed", {
        pipeline_id: "pipe-1",
        from_stage_id: "stage-pending",
        to_stage_id: "stage-approved",
        stage_name: "Aprovada — aguarda pagamento",
      }),
    ).toEqual([]);
  });

  it("rejects identical from_stage_id and to_stage_id", () => {
    const issues = validateTriggerForActivation("deal_stage_changed", {
      from_stage_id: "stage-same",
      to_stage_id: "stage-same",
    });
    expect(issues).toHaveLength(1);
    expect(issues[0].path).toBe("trigger.to_stage_id");
  });
});

describe("triggerMatches for deal_stage_changed & tag_added regression", () => {
  it("matches by pipeline_id, to_stage_id, from_stage_id, and case-insensitive stage_name", () => {
    const auto = makeAuto({
      trigger_config: {
        pipeline_id: "pipe-clientes",
        from_stage_id: "st-pending",
        to_stage_id: "st-approved",
        stage_name: "aprovada — aguarda pagamento",
      },
    });
    expect(
      triggerMatches(auto, {
        pipeline_id: "pipe-clientes",
        from_stage_id: "st-pending",
        to_stage_id: "st-approved",
        stage_name: "Aprovada — aguarda pagamento",
      }),
    ).toBe(true);

    // Mismatched pipeline
    expect(
      triggerMatches(auto, {
        pipeline_id: "pipe-parceiros",
        from_stage_id: "st-pending",
        to_stage_id: "st-approved",
        stage_name: "Aprovada — aguarda pagamento",
      }),
    ).toBe(false);

    // Mismatched target stage
    expect(
      triggerMatches(auto, {
        pipeline_id: "pipe-clientes",
        from_stage_id: "st-pending",
        to_stage_id: "st-paid",
        stage_name: "Paga — reserva confirmada",
      }),
    ).toBe(false);
  });

  it("rejects no-op transition where from_stage_id === to_stage_id", () => {
    const auto = makeAuto({ trigger_config: { pipeline_id: "pipe-clientes" } });
    expect(
      triggerMatches(auto, {
        pipeline_id: "pipe-clientes",
        from_stage_id: "st-approved",
        to_stage_id: "st-approved",
      }),
    ).toBe(false);
  });

  it("preserves existing tag_added matching behavior", () => {
    const tagAuto = makeAuto({
      trigger_type: "tag_added",
      trigger_config: { tag_id: "tag-123" },
    });
    expect(triggerMatches(tagAuto, { tag_id: "tag-123" })).toBe(true);
    expect(triggerMatches(tagAuto, { tag_id: "tag-other" })).toBe(false);
  });
});

describe("dispatchDealStageChanged & engine deduplication / is_active guard", () => {
  beforeEach(() => {
    h.state.owned = { id: "contact-1" };
    h.state.automations = [];
    h.state.steps = [];
    h.state.logs = [];
  });

  it("builds deterministic dedupe keys including bookingRevision", () => {
    expect(
      buildDealStageDedupeKey({
        dealId: "deal-99",
        toStageId: "st-approved",
        bookingRevision: 2,
      }),
    ).toBe("deal_stage_changed:deal-99:st-approved:rev:2");
  });

  it("ignores unchanged stage transitions without touching the engine", async () => {
    const res = await dispatchDealStageChanged({
      accountId: "acct-1",
      dealId: "deal-1",
      pipelineId: "pipe-1",
      fromStageId: "st-1",
      toStageId: "st-1",
      contactId: "contact-1",
    });
    expect(res).toEqual({ dispatched: false, reason: "unchanged" });
    expect(h.state.logs).toHaveLength(0);
  });

  it("respects is_active=false and executes only active automations", async () => {
    h.state.automations = [
      makeAuto({ id: "auto-draft", is_active: false, trigger_config: { pipeline_id: "pipe-1", to_stage_id: "st-2" } }),
      makeAuto({ id: "auto-live", is_active: true, trigger_config: { pipeline_id: "pipe-1", to_stage_id: "st-2" } }),
    ];

    const res = await dispatchDealStageChanged({
      accountId: "acct-1",
      dealId: "deal-1",
      pipelineId: "pipe-1",
      fromStageId: "st-1",
      toStageId: "st-2",
      contactId: "contact-1",
      bookingId: 101,
      bookingRevision: 2,
    });

    expect(res.dispatched).toBe(true);
    expect(h.state.logs).toHaveLength(1);
    expect(h.state.logs[0].automation_id).toBe("auto-live");
    expect(h.state.logs[0].trigger_event).toBe("deal_stage_changed:deal-1:st-2:rev:2");
  });

  it("deduplicates replays with the same (automation_id, deal_id, to_stage_id, booking_revision)", async () => {
    h.state.automations = [
      makeAuto({ id: "auto-live", is_active: true, trigger_config: { pipeline_id: "pipe-1", to_stage_id: "st-2" } }),
    ];

    const input = {
      accountId: "acct-1",
      dealId: "deal-1",
      pipelineId: "pipe-1",
      fromStageId: "st-1",
      toStageId: "st-2",
      contactId: "contact-1",
      bookingId: 101,
      bookingRevision: 2,
    };

    await dispatchDealStageChanged(input);
    await dispatchDealStageChanged(input); // exact replay

    expect(h.state.logs).toHaveLength(1);
  });

  it("does not break direct runAutomationsForTrigger for tag_added", async () => {
    h.state.automations = [
      makeAuto({ id: "auto-tag", trigger_type: "tag_added", trigger_config: { tag_id: "t1" }, is_active: true }),
    ];
    await runAutomationsForTrigger({
      accountId: "acct-1",
      triggerType: "tag_added",
      contactId: "contact-1",
      context: { tag_id: "t1" },
    });
    expect(h.state.logs).toHaveLength(1);
    expect(h.state.logs[0].trigger_event).toBe("tag_added");
  });
});
