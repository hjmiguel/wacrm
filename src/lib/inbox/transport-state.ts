export type InboxTransportState = 'mirror' | 'mirror_inactive' | 'conflict' | 'direct' | 'disconnected';

export function inboxTransportState(
  scope: { mirrored: boolean; channels: readonly string[] },
  directConfig: { status: string } | null,
): InboxTransportState {
  if (scope.mirrored) {
    // Even an unconnected local config deserves investigation before enabling
    // another sender. Do not present mirrored setup as an ordinary disconnect.
    if (directConfig) return 'conflict';
    return scope.channels.length > 0 ? 'mirror' : 'mirror_inactive';
  }
  return directConfig?.status === 'connected' ? 'direct' : 'disconnected';
}

export function isInboxTransportState(value: unknown): value is InboxTransportState {
  return value === 'mirror' || value === 'mirror_inactive' || value === 'conflict'
    || value === 'direct' || value === 'disconnected';
}
