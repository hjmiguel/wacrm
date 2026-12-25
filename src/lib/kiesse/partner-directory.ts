/** Commercial directory only. An approved partner is not a verified WhatsApp identity. */
export type PartnerDirectoryEvent = {
  schema_version: 1
  mbanji_user_id: number
  revision: number
  name: string
  phone_e164: string | null
  email: string | null
  approval_status: 'active' | 'inactive' | 'revoked'
}

const allowed = new Set(['schema_version', 'mbanji_user_id', 'revision', 'name',
  'phone_e164', 'email', 'approval_status'])

export function parsePartnerDirectoryEvent(raw: Uint8Array | string): PartnerDirectoryEvent | null {
  try {
    const v = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder('utf-8', { fatal: true }).decode(raw))
    if (!v || typeof v !== 'object' || Array.isArray(v) ||
        Object.keys(v).length !== allowed.size || Object.keys(v).some(k => !allowed.has(k))) return null
    if (v.schema_version !== 1 || !Number.isInteger(v.mbanji_user_id) ||
        v.mbanji_user_id <= 0 || v.mbanji_user_id > 2147483647 ||
        !Number.isSafeInteger(v.revision) || v.revision <= 0) return null
    if (typeof v.name !== 'string' || !v.name.trim() || v.name.trim().length > 160 ||
        /[\x00-\x1f\x7f]/.test(v.name)) return null
    if (v.phone_e164 !== null && (typeof v.phone_e164 !== 'string' ||
        !/^\+[1-9][0-9]{7,14}$/.test(v.phone_e164))) return null
    if (v.email !== null && (typeof v.email !== 'string' || v.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))) return null
    if (!['active','inactive','revoked'].includes(v.approval_status)) return null
    return { schema_version: 1, mbanji_user_id: v.mbanji_user_id, revision: v.revision,
      name: v.name.trim(), phone_e164: v.phone_e164, email: v.email, approval_status: v.approval_status }
  } catch { return null }
}
