/** Source-of-truth customer projection. Never an authentication or access grant. */
export type CustomerDirectoryEvent = {
  schema_version: 1
  event_type: 'customer_directory'
  mbanji_user_id: number
  revision: number
  name: string
  phone_e164: string | null
  email: string | null
  account_status: 'pending' | 'active' | 'revoked'
  phone_verified: boolean
}
const fields = ['schema_version','event_type','mbanji_user_id','revision','name','phone_e164',
  'email','account_status','phone_verified'] as const
export function parseCustomerDirectoryEvent(raw: string | Uint8Array): CustomerDirectoryEvent | null {
  try {
    const v = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder('utf-8',{fatal:true}).decode(raw))
    if (!v || typeof v !== 'object' || Array.isArray(v) ||
        Object.keys(v).length !== fields.length || fields.some(k=>!Object.prototype.hasOwnProperty.call(v,k))) return null
    if (v.schema_version !== 1 || v.event_type !== 'customer_directory' ||
        !Number.isInteger(v.mbanji_user_id) || v.mbanji_user_id < 1 || v.mbanji_user_id > 2147483647 ||
        !Number.isSafeInteger(v.revision) || v.revision < 1) return null
    if (typeof v.name !== 'string' || !v.name.trim() || v.name.trim().length > 160 ||
        /[\x00-\x1f\x7f]/.test(v.name)) return null
    if (v.phone_e164 !== null && (typeof v.phone_e164 !== 'string' ||
        !/^\+[1-9][0-9]{7,14}$/.test(v.phone_e164))) return null
    if (v.email !== null && (typeof v.email !== 'string' || v.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))) return null
    if (!['pending','active','revoked'].includes(v.account_status) ||
        typeof v.phone_verified !== 'boolean' || (v.phone_verified && !v.phone_e164)) return null
    // Pending/revoked accounts cannot link a contact as an active verified identity.
    return {...v, name:v.name.trim()} as CustomerDirectoryEvent
  } catch { return null }
}
export function customerPilotAllows(event: CustomerDirectoryEvent, id: string | undefined): boolean {
  // No implicit all-clients switch. Scope to official source ID, including revocations.
  return !!id && /^[1-9][0-9]{0,9}$/.test(id) && String(event.mbanji_user_id)===id
}
