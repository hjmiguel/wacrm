'use client';

import { useEffect, useState } from 'react';
import { MessageSquareReply, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

interface Values { enabled: boolean; pause_ai_on_reply: boolean; dedupe_seconds: number }
interface Channel extends Values { phone_number_id: string; name: string; available: boolean }
interface Audit { name: string; actor: string; previous: Values | null; next: Values; created_at: string }
interface Payload { channels: Channel[]; audit: Audit[]; bounds?: { dedupe_seconds: [number, number] } }

const API = '/api/kiesse/agent-reply-settings';
const describe = (v: Values | null) =>
  v ? (v.enabled ? 'Ligado' : 'Desligado') + ' · pausa da IA: ' + (v.pause_ai_on_reply ? 'sim' : 'não') + ' · duplicados: ' + v.dedupe_seconds + ' s' : 'Desligado';

function ChannelForm({ channel, bounds, onSaved }: { channel: Channel; bounds: [number, number]; onSaved: (p: Payload) => void }) {
  const [v, setV] = useState<Values>({ enabled: channel.enabled, pause_ai_on_reply: channel.pause_ai_on_reply, dedupe_seconds: channel.dedupe_seconds });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = v.enabled !== channel.enabled || v.pause_ai_on_reply !== channel.pause_ai_on_reply || v.dedupe_seconds !== channel.dedupe_seconds;

  const save = async () => {
    if (v.enabled && !channel.enabled && !window.confirm('Ligar as respostas da equipa pelo ' + channel.name + '?')) return;
    setSaving(true);
    setErrors({});
    try {
      const res = await fetch(API, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone_number_id: channel.phone_number_id, ...v }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(data.errors ?? {});
        toast.error(data.error ?? 'Não foi possível guardar a configuração.');
        return;
      }
      toast.success('Configuração guardada.');
      onSaved(data);
    } catch {
      toast.error('Não foi possível guardar a configuração.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-border bg-background p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium capitalize text-foreground">{channel.name}</span>
        <span className={'rounded-full px-2 py-0.5 text-xs font-medium ' + (channel.enabled ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground')}>
          {channel.enabled ? 'Ligado' : 'Desligado'}
        </span>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.enabled} disabled={saving || (!channel.available && !channel.enabled)} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />
        <span>Responder pelo {channel.name} quando o contacto escreveu por esse canal</span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.pause_ai_on_reply} disabled={saving} onChange={(e) => setV({ ...v, pause_ai_on_reply: e.target.checked })} />
        <span>Pausar a Kiesse nesta conversa depois de uma resposta da equipa</span>
      </label>
      <div className="max-w-xs space-y-1">
        <Label htmlFor={'ar-dedupe-' + channel.phone_number_id}>Bloquear mensagem repetida durante (segundos)</Label>
        <input id={'ar-dedupe-' + channel.phone_number_id} type="number" min={bounds[0]} max={bounds[1]} step={1}
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          value={Number.isNaN(v.dedupe_seconds) ? '' : v.dedupe_seconds} disabled={saving}
          onChange={(e) => setV({ ...v, dedupe_seconds: e.target.valueAsNumber })} />
        {errors.dedupe_seconds && <p className="text-xs text-destructive">{errors.dedupe_seconds}</p>}
      </div>
      {!channel.available && <p className="text-xs text-destructive">A ligação a este canal não está disponível.</p>}
      <Button type="button" size="sm" disabled={saving || !dirty} onClick={() => void save()}>
        <Save className="mr-1.5 h-3.5 w-3.5" />{saving ? 'A guardar…' : 'Guardar'}
      </Button>
    </div>
  );
}

export function KiesseAgentReplyPanel() {
  const [data, setData] = useState<Payload | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(API, { cache: 'no-store', signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => { if (payload) setData(payload); })
      .catch(() => { /* The rest of the settings page stays usable. */ });
    return () => ctrl.abort();
  }, []);

  if (!data?.channels?.length) return null;
  return (
    <section aria-label="Canal das respostas da equipa" className="mb-6 space-y-4 rounded-lg border border-border bg-muted/20 p-4">
      <div>
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <MessageSquareReply className="h-4 w-4 text-primary" />
          Canal das respostas da equipa
        </h4>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Quando ligado, a resposta escrita na caixa de entrada sai pelo canal onde chegou a última mensagem do contacto.
          Só aceita texto dentro da janela de 24 horas. Desligado, o envio mantém-se como hoje. Os envios automáticos não mudam.
        </p>
      </div>
      {data.channels.map((c) => (
        <ChannelForm key={c.phone_number_id + JSON.stringify(c)} channel={c} bounds={data.bounds?.dedupe_seconds ?? [10, 3600]} onSaved={setData} />
      ))}
      {data.audit.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">Últimas alterações auditadas ({data.audit.length})</summary>
          <ul className="mt-2 space-y-1">
            {data.audit.map((a) => (
              <li key={a.created_at + a.name} className="rounded border border-border bg-background px-2 py-1">
                {new Date(a.created_at).toLocaleString('pt-PT')} · {a.actor} · {a.name}: {describe(a.previous)} → <span className="font-medium text-foreground">{describe(a.next)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
