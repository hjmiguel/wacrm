import { createHmac, createHash, timingSafeEqual } from 'node:crypto'

const LIMIT = 8192
export const MAX_BOOKING_SNAPSHOT = LIMIT
export type BookingSnapshot = {
  version: 1; booking_id: number; role: 'clientes' | 'parceiros';
  test_mode: boolean; revision: number; phone: string;
  approval: 'pending' | 'approved' | 'rejected' | 'expired';
  payment: 'unpaid' | 'paid'; amount_minor: number; has_reference: boolean;
}
const keys = ['version','booking_id','role','test_mode','revision','phone','approval','payment','amount_minor','has_reference']
export function verifyBookingSignature(raw: Buffer, timestamp: string, signature: string, secret: string, now = Date.now()): boolean {
  if (raw.length > LIMIT || secret.length < 32 || !/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(signature)
    || Math.abs(Math.floor(now/1000)-Number(timestamp)) > 300) return false
  const expected = createHmac('sha256',secret).update('kiesse-booking-v1.'+timestamp+'.').update(raw).digest()
  return timingSafeEqual(expected,Buffer.from(signature,'hex'))
}
export function parseBookingSnapshot(raw: Buffer): BookingSnapshot | null {
  if (raw.length > LIMIT) return null
  let x: BookingSnapshot
  try { x=JSON.parse(raw.toString('utf8')) } catch { return null }
  if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== keys.length
    || !keys.every(k=>Object.hasOwn(x,k)) || x.version!==1
    || !Number.isSafeInteger(x.booking_id) || x.booking_id<=0
    || !Number.isSafeInteger(x.revision) || x.revision<=0
    || !['clientes','parceiros'].includes(x.role) || typeof x.test_mode!=='boolean'
    || typeof x.phone!=='string' || !/^\+[1-9]\d{7,14}$/.test(x.phone)
    || !['pending','approved','rejected','expired'].includes(x.approval)
    || !['unpaid','paid'].includes(x.payment)
    || !Number.isSafeInteger(x.amount_minor) || x.amount_minor<0 || x.amount_minor>99_999_999_999
    || typeof x.has_reference!=='boolean'
    || ((x.has_reference || x.payment==='paid') && (x.approval!=='approved' || x.amount_minor<=0))) return null
  return x
}
export function snapshotFingerprint(x: BookingSnapshot): string {
  return createHash('sha256').update(JSON.stringify(keys.map(k=>x[k as keyof BookingSnapshot]))).digest('hex')
}
