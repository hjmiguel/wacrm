'use client';

import { useEffect, useState } from 'react';
import { Activity, Eye, CalendarCheck, Clock, ShieldAlert, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface MetricsResponse {
  funnel: {
    window_days: number;
    totals: {
      quote_viewed: number;
      booking_requested: number;
      quote_expired: number;
      unique_quotes: number;
      conversion_rate_pct: number;
    };
    by_category: Record<
      string,
      { quote_viewed: number; booking_requested: number; quote_expired: number }
    >;
    recent_events: Array<{
      id: string;
      action: 'quote_viewed' | 'quote_expired' | 'booking_requested';
      quote_id: string;
      booking_id: number | null;
      category: string;
      object_id: number;
      channel: string;
      occurred_at: string;
    }>;
  };
  operations: {
    mirror_channels_total: number;
    mirror_channels_enabled: number;
    conversations_total: number;
    active_human_handoffs: number;
    template_scopes: {
      clientes: number;
      parceiros: number;
      all: number;
    };
  };
}

const ACTION_LABELS: Record<string, string> = {
  quote_viewed: 'Cotação aberta',
  booking_requested: 'Pedido de reserva',
  quote_expired: 'Cotação expirada',
};

export function KiesseOperationsPanel() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (windowDays: 7 | 30 | 90) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/kiesse/metrics?days=${windowDays}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as MetricsResponse;
      setData(json);
    } catch {
      setError('Não foi possível carregar as métricas operacionais Kiesse.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(days);
  }, [days]);

  return (
    <section
      aria-label="Métricas Kiesse — Funil quote_event e Operação"
      className="space-y-4 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">
            Kiesse — Funil quote_event (P1.V) &amp; Saúde Operacional (P1)
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          {([7, 30, 90] as const).map((w) => (
            <Button
              key={w}
              type="button"
              size="sm"
              variant={days === w ? 'default' : 'outline'}
              onClick={() => setDays(w)}
            >
              {w}d
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void load(days)}
            disabled={loading}
            title="Actualizar métricas"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-background/50 p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Cotações abertas</span>
                <Eye className="h-3.5 w-3.5" />
              </div>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {data.funnel.totals.quote_viewed}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.funnel.totals.unique_quotes} cotações únicas
              </p>
            </div>

            <div className="rounded-lg border border-border bg-background/50 p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Pedidos de reserva</span>
                <CalendarCheck className="h-3.5 w-3.5" />
              </div>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {data.funnel.totals.booking_requested}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Conversão: {data.funnel.totals.conversion_rate_pct}%
              </p>
            </div>

            <div className="rounded-lg border border-border bg-background/50 p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Cotações expiradas</span>
                <Clock className="h-3.5 w-3.5" />
              </div>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {data.funnel.totals.quote_expired}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Últimos {data.funnel.window_days} dias
              </p>
            </div>

            <div className="rounded-lg border border-border bg-background/50 p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Handoffs humanos activos</span>
                <ShieldAlert className="h-3.5 w-3.5" />
              </div>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {data.operations.active_human_handoffs}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.operations.mirror_channels_enabled}/{data.operations.mirror_channels_total} canais espelhados · {data.operations.conversations_total} conversas
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>
              Templates por WABA: <strong>{data.operations.template_scopes.clientes}</strong> Clientes (501) ·{' '}
              <strong>{data.operations.template_scopes.parceiros}</strong> Parceiros (050) ·{' '}
              <strong>{data.operations.template_scopes.all}</strong> Partilhados
            </span>
          </div>

          {Object.keys(data.funnel.by_category).length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-foreground">Por categoria</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(data.funnel.by_category).map(([cat, stats]) => (
                  <span
                    key={cat}
                    className="rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-foreground"
                  >
                    <strong className="uppercase">{cat}</strong>: {stats.quote_viewed} vistas · {stats.booking_requested} reservas · {stats.quote_expired} exp.
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.funnel.recent_events.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-foreground">Últimos eventos quote_event</p>
              <div className="max-h-48 overflow-y-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-2.5 py-1.5">Evento</th>
                      <th className="px-2.5 py-1.5">Categoria</th>
                      <th className="px-2.5 py-1.5">Reserva</th>
                      <th className="px-2.5 py-1.5">Canal</th>
                      <th className="px-2.5 py-1.5">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.funnel.recent_events.map((ev) => (
                      <tr key={ev.id}>
                        <td className="px-2.5 py-1.5 font-medium">
                          {ACTION_LABELS[ev.action] ?? ev.action}
                        </td>
                        <td className="px-2.5 py-1.5 uppercase">{ev.category}</td>
                        <td className="px-2.5 py-1.5">
                          {ev.booking_id ? `#${ev.booking_id}` : '—'}
                        </td>
                        <td className="px-2.5 py-1.5">{ev.channel}</td>
                        <td className="px-2.5 py-1.5 text-muted-foreground">
                          {new Date(ev.occurred_at).toLocaleString('pt-PT')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
