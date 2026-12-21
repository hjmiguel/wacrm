export const ALLOWED_PARTNER_PERMISSIONS = [
  'partner_portal',
  'bookings_read',
  'bookings_decide',
  'listings_read',
  'availability_write',
  'pricing_write',
  'revenues_read',
] as const

export type PartnerPermission = (typeof ALLOWED_PARTNER_PERMISSIONS)[number]

export const PARTNER_APPROVAL_STATUSES = ['active', 'revoked', 'inactive'] as const
export type PartnerApprovalStatus = (typeof PARTNER_APPROVAL_STATUSES)[number]

export type PartnerIdentitySyncPayload = {
  mbanji_user_id: number
  name: string
  verified_phone_e164: string
  approval_status: PartnerApprovalStatus
  permissions: PartnerPermission[]
  verified_at: string | null
  revoked_at: string | null
  revoked_reason: string | null
}

const ALLOWED_KEYS = new Set([
  'mbanji_user_id',
  'name',
  'verified_phone_e164',
  'approval_status',
  'permissions',
  'verified_at',
  'revoked_at',
  'revoked_reason',
])

const ALLOWED_PERM_SET = new Set<string>(ALLOWED_PARTNER_PERMISSIONS)
const E164_RE = /^\+[1-9][0-9]{7,14}$/
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/

export type ParsePartnerIdentityResult =
  | { ok: true; data: PartnerIdentitySyncPayload }
  | { ok: false; error: string }

function parseOptionalIso(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string' || !ISO_TS_RE.test(value)) return undefined
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return undefined
  return new Date(ms).toISOString()
}

export function parsePartnerIdentitySyncPayload(raw: Buffer | string): ParsePartnerIdentityResult {
  let obj: unknown
  try {
    obj = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'))
  } catch {
    return { ok: false, error: 'invalid_json' }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: 'invalid_object' }
  }
  const rec = obj as Record<string, unknown>

  // Strictly reject any unknown or forbidden fields (passwords, IBAN, tokens, etc.)
  for (const key of Object.keys(rec)) {
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false, error: `disallowed_field:${key}` }
    }
  }

  const userId = rec.mbanji_user_id
  if (typeof userId !== 'number' || !Number.isInteger(userId) || userId <= 0 || userId > 2_147_483_647) {
    return { ok: false, error: 'invalid_mbanji_user_id' }
  }

  const rawName = typeof rec.name === 'string' ? rec.name.trim() : ''
  if (!rawName || rawName.length > 160) {
    return { ok: false, error: 'invalid_name' }
  }

  const phone = typeof rec.verified_phone_e164 === 'string' ? rec.verified_phone_e164.trim() : ''
  if (!E164_RE.test(phone)) {
    return { ok: false, error: 'invalid_verified_phone_e164' }
  }

  const status = rec.approval_status
  if (typeof status !== 'string' || !(PARTNER_APPROVAL_STATUSES as readonly string[]).includes(status)) {
    return { ok: false, error: 'invalid_approval_status' }
  }

  if (!Array.isArray(rec.permissions)) {
    return { ok: false, error: 'invalid_permissions' }
  }
  const perms: PartnerPermission[] = []
  const seen = new Set<string>()
  for (const item of rec.permissions) {
    if (typeof item !== 'string' || !ALLOWED_PERM_SET.has(item)) {
      return { ok: false, error: `disallowed_permission:${String(item)}` }
    }
    if (!seen.has(item)) {
      seen.add(item)
      perms.push(item as PartnerPermission)
    }
  }

  const verifiedAt = parseOptionalIso(rec.verified_at)
  if (verifiedAt === undefined) {
    return { ok: false, error: 'invalid_verified_at' }
  }
  if (status === 'active' && !verifiedAt) {
    return { ok: false, error: 'missing_verified_at' }
  }

  const revokedAt = parseOptionalIso(rec.revoked_at)
  if (revokedAt === undefined) {
    return { ok: false, error: 'invalid_revoked_at' }
  }
  if (status === 'revoked' && !revokedAt) {
    return { ok: false, error: 'missing_revoked_at' }
  }
  if (status !== 'revoked' && revokedAt !== null) {
    return { ok: false, error: 'unexpected_revoked_at' }
  }

  const revokedReason =
    rec.revoked_reason === null || rec.revoked_reason === undefined
      ? null
      : typeof rec.revoked_reason === 'string'
        ? rec.revoked_reason.trim().slice(0, 200) || null
        : undefined
  if (revokedReason === undefined) {
    return { ok: false, error: 'invalid_revoked_reason' }
  }

  return {
    ok: true,
    data: {
      mbanji_user_id: userId,
      name: rawName,
      verified_phone_e164: phone,
      approval_status: status as PartnerApprovalStatus,
      permissions: status === 'active' ? perms : [],
      verified_at: verifiedAt,
      revoked_at: revokedAt,
      revoked_reason: status === 'revoked' ? revokedReason : null,
    },
  }
}
