import { describe, expect, it } from 'vitest';
import {
  filterTemplatesByChannel,
  isTemplateAllowedForChannel,
  isValidKiesseTemplateChannel,
  normalizeKiesseTemplateChannel,
} from './template-scope';

describe('kiesse template-scope', () => {
  it('validates and normalizes channel values', () => {
    expect(isValidKiesseTemplateChannel('clientes')).toBe(true);
    expect(isValidKiesseTemplateChannel('parceiros')).toBe(true);
    expect(isValidKiesseTemplateChannel('all')).toBe(true);
    expect(isValidKiesseTemplateChannel('other')).toBe(false);
    expect(isValidKiesseTemplateChannel(null)).toBe(false);
    expect(normalizeKiesseTemplateChannel('parceiros')).toBe('parceiros');
    expect(normalizeKiesseTemplateChannel(undefined)).toBe('all');
  });

  it('blocks cross-WABA template usage while allowing matching or shared scopes', () => {
    expect(isTemplateAllowedForChannel('clientes', 'clientes')).toBe(true);
    expect(isTemplateAllowedForChannel('clientes', 'parceiros')).toBe(false);
    expect(isTemplateAllowedForChannel('parceiros', 'parceiros')).toBe(true);
    expect(isTemplateAllowedForChannel('parceiros', 'clientes')).toBe(false);
    expect(isTemplateAllowedForChannel('all', 'clientes')).toBe(true);
    expect(isTemplateAllowedForChannel('all', 'parceiros')).toBe(true);
    expect(isTemplateAllowedForChannel('clientes', null)).toBe(true);
  });

  it('filters template lists cleanly by channel', () => {
    const items = [
      { id: '1', kiesse_channel: 'clientes' as const },
      { id: '2', kiesse_channel: 'parceiros' as const },
      { id: '3', kiesse_channel: 'all' as const },
      { id: '4' },
    ];
    expect(filterTemplatesByChannel(items, 'any').map((i) => i.id)).toEqual(['1', '2', '3', '4']);
    expect(filterTemplatesByChannel(items, 'clientes').map((i) => i.id)).toEqual(['1']);
    expect(filterTemplatesByChannel(items, 'parceiros').map((i) => i.id)).toEqual(['2']);
    expect(filterTemplatesByChannel(items, 'all').map((i) => i.id)).toEqual(['3', '4']);
  });
});
