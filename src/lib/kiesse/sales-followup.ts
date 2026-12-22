import { buildHandoffSignature } from '@/lib/kiesse/handoff';

export const SALES_FOLLOWUP_STAGES = [
  'opcoes_cotacao',
  'resumo_confirmacao',
  'qualificacao',
] as const;

export type SalesFollowupStage = (typeof SALES_FOLLOWUP_STAGES)[number];

export interface SalesFollowupConfig {
  kiesse_sales_followup_enabled: boolean;
  kiesse_sales_followup_pilot_only: boolean;
  kiesse_sales_followup_pilot_allowlist: string;
  kiesse_sales_followup_first_delay_minutes: number;
  kiesse_sales_followup_second_delay_hours: number;
  kiesse_sales_followup_max_reminders: number;
  kiesse_sales_followup_max_age_hours: number;
  kiesse_sales_followup_stages: SalesFollowupStage[];
  kiesse_sales_followup_template: string;
  kiesse_sales_followup_template_lang: string;
  kiesse_sales_followup_text_first: string;
  kiesse_sales_followup_text_second: string;
  kiesse_sales_followup_novelty_text: string;
  defaults: {
    text_first_options: string;
    text_first_review: string;
    text_first_qualify: string;
    text_second: string;
  };
  bounds: {
    first_delay_minutes: [number, number, number];
    second_delay_hours: [number, number, number];
    max_reminders: [number, number, number];
    max_age_hours: [number, number, number];
    stages: string[];
    text_max: number;
    novelty_max: number;
  };
}

export interface SalesFollowupAuditItem {
  setting_key: string;
  old_value: string;
  new_value: string;
  actor: string;
  created_at: string;
}

export interface SalesFollowupStats {
  sent_total: number;
  sent_24h: number;
  failed_total: number;
  last_sent_at: string | null;
  recent_audit: SalesFollowupAuditItem[];
}

export interface SalesFollowupBridgeResult {
  ok: boolean;
  status?: number;
  error?: string;
  errors?: Record<string, string>;
  updated?: string[];
  config?: SalesFollowupConfig;
  stats?: SalesFollowupStats;
}

export const SALES_FOLLOWUP_ALLOWED_KEYS = [
  'kiesse_sales_followup_enabled',
  'kiesse_sales_followup_pilot_only',
  'kiesse_sales_followup_pilot_allowlist',
  'kiesse_sales_followup_first_delay_minutes',
  'kiesse_sales_followup_second_delay_hours',
  'kiesse_sales_followup_max_reminders',
  'kiesse_sales_followup_max_age_hours',
  'kiesse_sales_followup_stages',
  'kiesse_sales_followup_template',
  'kiesse_sales_followup_template_lang',
  'kiesse_sales_followup_text_first',
  'kiesse_sales_followup_text_second',
  'kiesse_sales_followup_novelty_text',
] as const;

export type SalesFollowupKey = (typeof SALES_FOLLOWUP_ALLOWED_KEYS)[number];

const INT_BOUNDS: Record<string, [number, number]> = {
  kiesse_sales_followup_first_delay_minutes: [5, 1440],
  kiesse_sales_followup_second_delay_hours: [1, 168],
  kiesse_sales_followup_max_reminders: [1, 2],
  kiesse_sales_followup_max_age_hours: [1, 168],
};

const BOOL_KEYS = new Set<string>([
  'kiesse_sales_followup_enabled',
  'kiesse_sales_followup_pilot_only',
]);

export function resolveSalesFollowupEndpointUrl(
  env: Record<string, string | undefined> = process.env
): string | null {
  const explicit = env.KIESSE_SALES_FOLLOWUP_SETTINGS_URL?.trim();
  if (explicit) {
    try {
      const u = new URL(explicit);
      if (u.protocol === 'https:') return u.toString();
    } catch {
      return null;
    }
    return null;
  }
  const handoffUrl = env.KIESSE_HANDOFF_SYNC_URL?.trim();
  if (!handoffUrl) return null;
  try {
    const parsed = new URL(handoffUrl);
    if (parsed.protocol !== 'https:') return null;
    parsed.pathname = '/api/kiesse/crm/sales-followup/settings';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateSalesFollowupPatch(
  input: Record<string, unknown>
): { ok: true; settings: Record<string, string> } | { ok: false; errors: Record<string, string> } {
  const allowed = new Set<string>(SALES_FOLLOWUP_ALLOWED_KEYS);
  const errors: Record<string, string> = {};
  const settings: Record<string, string> = {};

  for (const [key, raw] of Object.entries(input)) {
    if (!allowed.has(key)) {
      errors[key] = 'Parâmetro não reconhecido.';
      continue;
    }

    if (BOOL_KEYS.has(key)) {
      if (typeof raw === 'boolean') {
        settings[key] = raw ? '1' : '0';
      } else if (raw === '0' || raw === '1' || raw === 0 || raw === 1) {
        settings[key] = String(raw) === '1' ? '1' : '0';
      } else {
        errors[key] = 'Valor booleano inválido.';
      }
      continue;
    }

    if (key in INT_BOUNDS) {
      const [min, max] = INT_BOUNDS[key];
      const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
      if (!Number.isInteger(num) || num < min || num > max) {
        errors[key] = `Valor deve ser um inteiro entre ${min} e ${max}.`;
      } else {
        settings[key] = String(num);
      }
      continue;
    }

    if (key === 'kiesse_sales_followup_stages') {
      const list = Array.isArray(raw)
        ? raw.map((v) => String(v).trim()).filter(Boolean)
        : String(raw ?? '')
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean);
      const validSet = new Set<string>(SALES_FOLLOWUP_STAGES);
      const invalid = list.filter((s) => !validSet.has(s));
      if (invalid.length > 0) {
        errors[key] = `Ponto de paragem inválido: ${invalid.join(', ')}.`;
      } else if (list.length === 0) {
        errors[key] = 'Seleccione pelo menos um ponto de paragem.';
      } else {
        settings[key] = [...new Set(list)].join(',');
      }
      continue;
    }

    if (key === 'kiesse_sales_followup_pilot_allowlist') {
      const str = String(raw ?? '').trim();
      if (str === '') {
        settings[key] = '';
      } else {
        const parts = str
          .split(/[,;\n]+/)
          .map((p) => p.replace(/\D+/g, ''))
          .filter(Boolean);
        const bad = parts.find((p) => p.length < 8 || p.length > 15);
        if (bad) {
          errors[key] = 'Cada número na lista piloto deve ter entre 8 e 15 dígitos.';
        } else {
          settings[key] = [...new Set(parts)].join(',');
        }
      }
      continue;
    }

    if (key === 'kiesse_sales_followup_template') {
      const str = String(raw ?? '').trim();
      if (str !== '' && !/^[a-z0-9_]{1,128}$/.test(str)) {
        errors[key] = 'Nome de template inválido (use apenas minúsculas, dígitos e _).';
      } else {
        settings[key] = str;
      }
      continue;
    }

    if (key === 'kiesse_sales_followup_template_lang') {
      const str = String(raw ?? '').trim();
      if (str !== '' && !/^[a-z]{2}(_[A-Z]{2})?$/.test(str)) {
        errors[key] = 'Idioma inválido (ex.: pt_PT, pt_BR, en_US).';
      } else {
        settings[key] = str || 'pt_PT';
      }
      continue;
    }

    if (
      key === 'kiesse_sales_followup_text_first' ||
      key === 'kiesse_sales_followup_text_second' ||
      key === 'kiesse_sales_followup_novelty_text'
    ) {
      const maxLen = key === 'kiesse_sales_followup_novelty_text' ? 300 : 900;
      const str = String(raw ?? '').trim();
      if (str.length > maxLen) {
        errors[key] = `O texto não pode exceder ${maxLen} caracteres.`;
      } else {
        settings[key] = str;
      }
    }
  }

  if (
    settings.kiesse_sales_followup_first_delay_minutes &&
    settings.kiesse_sales_followup_second_delay_hours
  ) {
    const first = Number(settings.kiesse_sales_followup_first_delay_minutes);
    const second = Number(settings.kiesse_sales_followup_second_delay_hours);
    if (second * 60 <= first) {
      errors.kiesse_sales_followup_second_delay_hours =
        'O 2.º contacto tem de ser posterior ao 1.º contacto.';
    }
  }

  if (Object.keys(settings).length === 0 && Object.keys(errors).length === 0) {
    return { ok: false, errors: { _form: 'Nenhum parâmetro para actualizar.' } };
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, settings };
}

async function callMbanjiSalesFollowup(
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env
): Promise<SalesFollowupBridgeResult> {
  const url = resolveSalesFollowupEndpointUrl(env);
  const secret = env.KIESSE_HANDOFF_SYNC_SECRET?.trim() ?? '';
  if (!url || secret.length < 16) {
    return { ok: false, status: 503, error: 'bridge_unconfigured' };
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify(payload);
  const signature = buildHandoffSignature(secret, timestamp, rawBody);

  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Kiesse-Timestamp': timestamp,
        'X-Kiesse-Signature': signature,
      },
      body: rawBody,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || data.ok !== true) {
      return {
        ok: false,
        status: res.status,
        error: typeof data?.error === 'string' ? data.error : `http_${res.status}`,
        errors:
          data?.errors && typeof data.errors === 'object'
            ? (data.errors as Record<string, string>)
            : undefined,
      };
    }

    return {
      ok: true,
      status: res.status,
      updated: Array.isArray(data.updated) ? (data.updated as string[]) : undefined,
      config: data.config as SalesFollowupConfig,
      stats: data.stats as SalesFollowupStats,
    };
  } catch {
    return { ok: false, status: 502, error: 'bridge_unreachable' };
  }
}

export async function readSalesFollowupFromMbanji(
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env
): Promise<SalesFollowupBridgeResult> {
  return callMbanjiSalesFollowup({ action: 'read' }, fetchImpl, env);
}

export async function updateSalesFollowupOnMbanji(
  settings: Record<string, string>,
  actor: { accountId: string; userId: string },
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env
): Promise<SalesFollowupBridgeResult> {
  return callMbanjiSalesFollowup(
    {
      action: 'update',
      settings,
      actor: { account_id: actor.accountId, user_id: actor.userId },
    },
    fetchImpl,
    env
  );
}
