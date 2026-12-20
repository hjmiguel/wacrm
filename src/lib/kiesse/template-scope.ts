export type KiesseTemplateChannel = 'clientes' | 'parceiros' | 'all';

export const KIESSE_TEMPLATE_CHANNELS: readonly KiesseTemplateChannel[] = [
  'clientes',
  'parceiros',
  'all',
] as const;

export const KIESSE_CHANNEL_LABELS: Record<KiesseTemplateChannel, string> = {
  clientes: 'Clientes (501)',
  parceiros: 'Parceiros (050)',
  all: 'Todos os canais',
};

export function isValidKiesseTemplateChannel(
  value: unknown
): value is KiesseTemplateChannel {
  return value === 'clientes' || value === 'parceiros' || value === 'all';
}

export function normalizeKiesseTemplateChannel(
  value: unknown
): KiesseTemplateChannel {
  return isValidKiesseTemplateChannel(value) ? value : 'all';
}

/**
 * Prevents using a template registered for WABA Clientes on WABA Parceiros
 * (and vice-versa). Templates marked 'all' or calls without a specific target
 * channel remain permitted.
 */
export function isTemplateAllowedForChannel(
  templateChannel: KiesseTemplateChannel | null | undefined,
  targetChannel: 'clientes' | 'parceiros' | null | undefined
): boolean {
  if (!targetChannel) return true;
  const scope = normalizeKiesseTemplateChannel(templateChannel);
  return scope === 'all' || scope === targetChannel;
}

export function filterTemplatesByChannel<
  T extends { kiesse_channel?: KiesseTemplateChannel | null },
>(templates: readonly T[], filter: KiesseTemplateChannel | 'any'): T[] {
  if (filter === 'any') return [...templates];
  return templates.filter(
    (tpl) => normalizeKiesseTemplateChannel(tpl.kiesse_channel) === filter
  );
}
