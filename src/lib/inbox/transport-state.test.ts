import { describe, expect, it } from 'vitest';
import { inboxTransportState, isInboxTransportState } from './transport-state';

describe('inbox transport state', () => {
  const noMirror = { mirrored: false, channels: [] };
  const mirror = { mirrored: true, channels: ['clientes', 'parceiros'] };
  it('does not instruct an intentional native mirror to connect a second sender', () => {
    expect(inboxTransportState(mirror, null)).toBe('mirror');
  });
  it('reports disabled mirror separately', () => {
    expect(inboxTransportState({ mirrored: true, channels: [] }, null)).toBe('mirror_inactive');
  });
  it('warns about simultaneous or incomplete local sender configuration', () => {
    for (const status of ['connected', 'disconnected']) {
      expect(inboxTransportState(mirror, { status })).toBe('conflict');
    }
  });
  it('preserves direct accounts', () => {
    expect(inboxTransportState(noMirror, { status: 'connected' })).toBe('direct');
    expect(inboxTransportState(noMirror, null)).toBe('disconnected');
    expect(inboxTransportState(noMirror, { status: 'error' })).toBe('disconnected');
  });
  it('does not treat an unknown server response as disconnected', () => {
    expect(isInboxTransportState('unknown')).toBe(false);
    expect(isInboxTransportState('mirror')).toBe(true);
    expect(isInboxTransportState(null)).toBe(false);
  });
});
