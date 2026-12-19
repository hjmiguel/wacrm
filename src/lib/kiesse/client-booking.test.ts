import { describe, expect, test, vi } from 'vitest'
import {
  buildClientBookingSnapshot,
  clientBookingEnabled,
  commandClientBooking,
  parseClientCommand,
  sanitizeClientResult,
  syncClientBookingPipeline,
  type ClientBookingScope,
} from './client-booking'

const scope: ClientBookingScope = {
  accountId: '11111111-1111-4111-8111-111111111111',
  actorId: '22222222-2222-4222-8222-222222222222',
  phoneNumberId: '123456789012345',
  phone: '+244946229416',
}

const enabledEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  KIESSE_CRM_CLIENT_BOOKING_ENABLED: 'true',
  KIESSE_CRM_CLIENT_BOOKING_SECRET: 'c'.repeat(40),
  KIESSE_CRM_CLIENT_BOOKING_WORKSPACE_ID: scope.accountId,
  KIESSE_CRM_CLIENT_BOOKING_PHONE_NUMBER_ID: scope.phoneNumberId,
  KIESSE_CRM_CLIENT_BOOKING_PILOT_PHONE: scope.phone,
  KIESSE_CRM_BUSINESS_SECRET: 'b'.repeat(40),
  KIESSE_CRM_DECISION_SECRET: 'd'.repeat(40),
  KIESSE_BOOKING_SYNC_SECRET: 's'.repeat(40),
  KIESSE_BOOKING_SYNC_ENABLED: 'true',
}

describe('kiesse client-booking guardrails', () => {
  test('disabled by default unless all scoped env vars and distinct secret are set', () => {
    expect(clientBookingEnabled(scope, { NODE_ENV: 'test' })).toBe(false)
    expect(clientBookingEnabled(scope, enabledEnv)).toBe(true)
    expect(
      clientBookingEnabled(scope, {
        ...enabledEnv,
        KIESSE_CRM_CLIENT_BOOKING_SECRET: enabledEnv.KIESSE_CRM_DECISION_SECRET,
      })
    ).toBe(false)
    expect(
      clientBookingEnabled({ ...scope, phone: '+244911111111' }, enabledEnv)
    ).toBe(false)
  })

  test('validates positive amounts, dates, and service-specific fields', () => {
    expect(
      parseClientCommand({
        action: 'prepare',
        args: {
          service: 'space',
          offer_id: 10,
          start_date: '2026-12-25',
          end_date: '2026-12-27',
          guests: 2,
          expected_amount_minor: 0,
        },
      })
    ).toBeNull()

    expect(
      parseClientCommand({
        action: 'prepare',
        args: {
          service: 'hotel',
          offer_id: 10,
          start_date: '2026-12-25',
          end_date: '2026-12-27',
          guests: 2,
          expected_amount_minor: 5000000,
        },
      })
    ).toBeNull()

    expect(
      parseClientCommand({
        action: 'prepare',
        args: {
          service: 'hotel',
          offer_id: 10,
          room_id: 3,
          start_date: '2026-12-25',
          end_date: '2026-12-27',
          guests: 2,
          expected_amount_minor: 5000000,
        },
      })
    ).not.toBeNull()

    expect(
      parseClientCommand({
        action: 'prepare',
        args: {
          service: 'boat',
          offer_id: 5,
          start_date: '2026-12-25',
          end_date: '2026-12-25',
          guests: 4,
          expected_amount_minor: 1500000,
          start_time: '10:30',
          duration_hours: 3,
        },
      })
    ).not.toBeNull()
  })

  test('requires explicit confirmed: true on execute', () => {
    const ticket = 'A'.repeat(48)
    expect(parseClientCommand({ action: 'execute', args: { ticket, confirmed: false } })).toBeNull()
    expect(parseClientCommand({ action: 'execute', args: { ticket } })).toBeNull()
    expect(parseClientCommand({ action: 'execute', args: { ticket, confirmed: true } })).toEqual({
      action: 'execute',
      args: { ticket, confirmed: true },
    })
  })

  test('blocks references before partner approval and inconsistent payment states', () => {
    const cmd = { action: 'payment_status' as const, args: { booking_id: 1001 } }

    expect(
      sanitizeClientResult(cmd, {
        state: 'found',
        booking_id: 1001,
        approval: 'pending',
        payment: 'unpaid',
        amount_minor: 500000,
        has_reference: true,
      })
    ).toEqual({ state: 'unavailable' })

    expect(
      sanitizeClientResult(cmd, {
        state: 'found',
        booking_id: 1001,
        approval: 'approved',
        payment: 'paid',
        amount_minor: 0,
        has_reference: false,
      })
    ).toEqual({ state: 'unavailable' })

    expect(
      sanitizeClientResult(cmd, {
        state: 'found',
        booking_id: 1001,
        approval: 'approved',
        payment: 'unpaid',
        amount_minor: 500000,
        has_reference: true,
      })
    ).toEqual({
      state: 'found',
      booking_id: 1001,
      approval: 'approved',
      payment: 'unpaid',
      amount_minor: 500000,
      has_reference: true,
    })
  })

  test('never retries automatically on transport failure after execute and returns uncertain', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('network timeout'))
    const result = await commandClientBooking(
      scope,
      { action: 'execute', args: { ticket: 'T'.repeat(48), confirmed: true } },
      { fetchFn: fetchFn as unknown as typeof fetch, env: enabledEnv }
    )
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ state: 'uncertain' })
  })

  test('automatically syncs verified client bookings into Kiesse Clientes pipeline idempotently', async () => {
    const createdResult = {
      state: 'created',
      booking_id: 1000099,
      approval: 'pending',
      payment: 'unpaid',
      amount_minor: 5000000,
      has_reference: false,
    }
    const snap = buildClientBookingSnapshot(scope, createdResult, 1797600000)
    expect(snap).toMatchObject({
      version: 1,
      booking_id: 1000099,
      role: 'clientes',
      test_mode: true,
      approval: 'pending',
      payment: 'unpaid',
      amount_minor: 5000000,
      has_reference: false,
    })

    const rpc = vi.fn().mockResolvedValue({ data: { state: 'synced' }, error: null })
    const state = await syncClientBookingPipeline(scope, createdResult, {
      rpc,
      env: enabledEnv,
      now: 1797600000_000,
    })
    expect(state).toBe('synced')
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith(
      'sync_kiesse_booking',
      expect.objectContaining({
        p_account_id: scope.accountId,
        p_booking_id: 1000099,
        p_role: 'clientes',
        p_test_mode: true,
        p_has_reference: false,
      })
    )

    // When booking sync is disabled, returns disabled without invoking RPC
    const disabledState = await syncClientBookingPipeline(scope, createdResult, {
      rpc,
      env: { ...enabledEnv, KIESSE_BOOKING_SYNC_ENABLED: 'false' },
    })
    expect(disabledState).toBe('disabled')
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
