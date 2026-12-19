'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

type ServiceType = 'hotel' | 'space' | 'tour' | 'event' | 'boat';

interface PreparedBooking {
  ticket: string;
  service: ServiceType;
  offer_id: number;
  start_date: string;
  end_date: string;
  guests: number;
  amount_minor: number;
  service_title: string;
  expires_in: number;
}

interface PaymentStatusView {
  booking_id: number;
  approval: 'pending' | 'approved' | 'rejected' | 'expired';
  payment: 'unpaid' | 'paid';
  amount_minor: number;
  has_reference: boolean;
  pipeline_sync?: string;
}

function formatAoa(amountMinor: number): string {
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency',
    currency: 'AOA',
    minimumFractionDigits: 2,
  }).format(amountMinor / 100);
}

const APPROVAL_LABELS: Record<PaymentStatusView['approval'], string> = {
  pending: 'Aguarda aprovação do parceiro',
  approved: 'Aprovada pelo parceiro',
  rejected: 'Recusada pelo parceiro',
  expired: 'Expirada',
};

export function KiesseClientBookingPanel() {
  const [loaded, setLoaded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [pipelineSyncEnabled, setPipelineSyncEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  // Booking draft fields
  const [service, setService] = useState<ServiceType>('space');
  const [offerId, setOfferId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [guests, setGuests] = useState('2');
  const [amountAoa, setAmountAoa] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [durationHours, setDurationHours] = useState('2');

  const [pending, setPending] = useState<PreparedBooking | null>(null);
  const [lookupBookingId, setLookupBookingId] = useState('');
  const [paymentView, setPaymentView] = useState<PaymentStatusView | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/ai/kiesse-client-bookings', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        setEnabled(d.enabled === true);
        setPipelineSyncEnabled(d.pipeline_sync_enabled === true);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      setPending(null);
      setStatusMessage(
        'O bilhete de confirmação expirou após 3 minutos. Prepare novamente antes de confirmar.'
      );
    }, 180_000);
    return () => window.clearTimeout(timer);
  }, [pending]);

  async function postCommand(action: 'prepare' | 'execute' | 'payment_status', args: Record<string, unknown>) {
    const res = await fetch('/api/ai/kiesse-client-bookings', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, args }),
    });
    return res.json();
  }

  const parsedOfferId = /^[1-9]\d*$/.test(offerId) ? Number(offerId) : 0;
  const parsedGuests = /^[1-9]\d*$/.test(guests) ? Number(guests) : 0;
  const parsedAmountMinor =
    Number.isFinite(Number(amountAoa)) && Number(amountAoa) > 0
      ? Math.round(Number(amountAoa) * 100)
      : 0;
  const parsedRoomId = /^[1-9]\d*$/.test(roomId) ? Number(roomId) : 0;
  const parsedDuration = /^[1-9]\d*$/.test(durationHours) ? Number(durationHours) : 0;

  const canPrepare =
    enabled &&
    !busy &&
    !pending &&
    parsedOfferId > 0 &&
    parsedGuests >= 1 &&
    parsedGuests <= 100 &&
    parsedAmountMinor > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(endDate) &&
    (service !== 'hotel' || parsedRoomId > 0) &&
    (service !== 'boat' || (/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) && parsedDuration >= 1 && parsedDuration <= 168));

  async function handlePrepare() {
    if (!canPrepare) return;
    setBusy(true);
    setStatusMessage('');
    try {
      const args: Record<string, unknown> = {
        service,
        offer_id: parsedOfferId,
        start_date: startDate,
        end_date: endDate,
        guests: parsedGuests,
        expected_amount_minor: parsedAmountMinor,
      };
      if (service === 'hotel') args.room_id = parsedRoomId;
      if (service === 'boat') {
        args.start_time = startTime;
        args.duration_hours = parsedDuration;
      }
      const d = await postCommand('prepare', args);
      if (d.state === 'prepared' && typeof d.ticket === 'string') {
        setPending({
          ticket: d.ticket,
          service,
          offer_id: parsedOfferId,
          start_date: startDate,
          end_date: endDate,
          guests: parsedGuests,
          amount_minor: d.amount_minor,
          service_title: String(d.service_title ?? ''),
          expires_in: Number(d.expires_in ?? 180),
        });
      } else if (d.state === 'price_changed') {
        setStatusMessage('O valor indicado não coincide com o preço actual na Mbanji. Verifique o valor antes de preparar.');
      } else if (d.state === 'authentication_required') {
        setStatusMessage('Sessão do cliente piloto não autenticada na Mbanji.');
      } else if (d.state === 'not_eligible') {
        setStatusMessage('Oferta indisponível ou não elegível para reserva.');
      } else {
        setStatusMessage('Não foi possível preparar a reserva. Verifique os dados e tente novamente.');
      }
    } catch {
      setStatusMessage('Erro de comunicação ao preparar a reserva.');
    } finally {
      setBusy(false);
    }
  }

  async function handleExecute() {
    if (!pending || !enabled || busy) return;
    const current = pending;
    setPending(null);
    setBusy(true);
    setStatusMessage('');
    try {
      const d = await postCommand('execute', { ticket: current.ticket, confirmed: true });
      if (d.state === 'created' && typeof d.booking_id === 'number') {
        setLookupBookingId(String(d.booking_id));
        setPaymentView({
          booking_id: d.booking_id,
          approval: 'pending',
          payment: 'unpaid',
          amount_minor: d.amount_minor,
          has_reference: false,
          pipeline_sync: typeof d.pipeline_sync === 'string' ? d.pipeline_sync : undefined,
        });
        setStatusMessage(
          `Reserva #${d.booking_id} criada na Mbanji em estado pendente de aprovação do parceiro. Nenhuma referência Multicaixa foi emitida.`
        );
      } else if (d.state === 'expired') {
        setStatusMessage('O bilhete expirou antes da confirmação. Prepare uma nova reserva.');
      } else if (d.state === 'uncertain') {
        setStatusMessage(
          'Resultado incerto após falha de comunicação. Não repita automaticamente — consulte o estado da reserva antes de qualquer nova acção.'
        );
      } else {
        setStatusMessage('A reserva não foi executada. Verifique o estado da oferta ou da sessão.');
      }
    } catch {
      setStatusMessage(
        'Resultado incerto após erro de rede. Não repita o pedido — consulte primeiro o estado da reserva.'
      );
    } finally {
      setBusy(false);
    }
  }

  const validLookupId = /^[1-9]\d*$/.test(lookupBookingId) && Number.isSafeInteger(Number(lookupBookingId));

  async function handlePaymentStatus() {
    if (!enabled || busy || !validLookupId) return;
    setBusy(true);
    setStatusMessage('');
    try {
      const d = await postCommand('payment_status', { booking_id: Number(lookupBookingId) });
      if (d.state === 'found' && typeof d.booking_id === 'number') {
        setPaymentView({
          booking_id: d.booking_id,
          approval: d.approval,
          payment: d.payment,
          amount_minor: d.amount_minor,
          has_reference: Boolean(d.has_reference),
          pipeline_sync: typeof d.pipeline_sync === 'string' ? d.pipeline_sync : undefined,
        });
      } else if (d.state === 'authentication_required') {
        setStatusMessage('Sessão do cliente piloto não autenticada na Mbanji.');
      } else {
        setPaymentView(null);
        setStatusMessage('Reserva não encontrada ou não elegível para o número piloto.');
      }
    } catch {
      setStatusMessage('Não foi possível consultar o estado de pagamento.');
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return null;

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-4"
      aria-label="Ferramentas operacionais da Kiesse Clientes"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Kiesse Clientes — Operações piloto
          </h3>
          <p className="text-xs text-muted-foreground">
            Criação protegida de reservas na Mbanji com dupla confirmação, idempotência persistente e consulta de pagamento Multicaixa. O CRM não envia WhatsApp nem emite referências directamente.
          </p>
        </div>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
            enabled
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          {enabled ? 'Piloto activo' : 'Desactivado por omissão'}
        </span>
      </div>

      {!enabled && (
        <p className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          A integração operacional de reservas da Kiesse Clientes encontra-se desactivada por segurança até activação explícita para o número piloto. O canal WhatsApp continua gerido exclusivamente pela Mbanji.
        </p>
      )}

      {enabled && (
        <div className="space-y-4">
          <div className="space-y-3 rounded-md border border-border p-3">
            <h4 className="text-sm font-semibold">1. Preparar reserva (dupla confirmação)</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="kiesse-client-service">Serviço</Label>
                <select
                  id="kiesse-client-service"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={service}
                  disabled={busy || !!pending}
                  onChange={(e) => setService(e.target.value as ServiceType)}
                >
                  <option value="space">Espaço / Alojamento</option>
                  <option value="hotel">Hotel</option>
                  <option value="tour">Tour</option>
                  <option value="event">Evento</option>
                  <option value="boat">Barco / Experiência</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="kiesse-client-offer">ID da oferta</Label>
                <input
                  id="kiesse-client-offer"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  inputMode="numeric"
                  value={offerId}
                  disabled={busy || !!pending}
                  placeholder="Ex.: 42"
                  onChange={(e) => setOfferId(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="kiesse-client-guests">Hóspedes</Label>
                <input
                  id="kiesse-client-guests"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  inputMode="numeric"
                  value={guests}
                  disabled={busy || !!pending}
                  onChange={(e) => setGuests(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="kiesse-client-start">Data de início</Label>
                <input
                  id="kiesse-client-start"
                  type="date"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={startDate}
                  disabled={busy || !!pending}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="kiesse-client-end">Data de fim</Label>
                <input
                  id="kiesse-client-end"
                  type="date"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={endDate}
                  disabled={busy || !!pending}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="kiesse-client-amount">Montante esperado (AOA)</Label>
                <input
                  id="kiesse-client-amount"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  inputMode="decimal"
                  value={amountAoa}
                  disabled={busy || !!pending}
                  placeholder="Ex.: 50000"
                  onChange={(e) => setAmountAoa(e.target.value)}
                />
              </div>
              {service === 'hotel' && (
                <div className="space-y-1">
                  <Label htmlFor="kiesse-client-room">ID do quarto</Label>
                  <input
                    id="kiesse-client-room"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    inputMode="numeric"
                    value={roomId}
                    disabled={busy || !!pending}
                    placeholder="Obrigatório para hotel"
                    onChange={(e) => setRoomId(e.target.value)}
                  />
                </div>
              )}
              {service === 'boat' && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="kiesse-client-time">Hora de início (HH:MM)</Label>
                    <input
                      id="kiesse-client-time"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      value={startTime}
                      disabled={busy || !!pending}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kiesse-client-hours">Duração (horas)</Label>
                    <input
                      id="kiesse-client-hours"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      inputMode="numeric"
                      value={durationHours}
                      disabled={busy || !!pending}
                      onChange={(e) => setDurationHours(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            {!pending && (
              <Button type="button" size="sm" disabled={!canPrepare} onClick={() => void handlePrepare()}>
                Preparar reserva
              </Button>
            )}

            {pending && (
              <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
                <p className="text-sm font-semibold">
                  Confirmação obrigatória — {pending.service_title}
                </p>
                <p className="text-xs text-muted-foreground">
                  Datas: {pending.start_date} a {pending.end_date} · {pending.guests} hóspede(s) · Total validado:{' '}
                  <strong>{formatAoa(pending.amount_minor)}</strong>
                </p>
                <p className="text-xs text-muted-foreground">
                  A reserva ficará pendente de aprovação do parceiro. Nenhuma referência Multicaixa será emitida antes dessa aprovação. Bilhete válido por 3 minutos.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={busy} onClick={() => void handleExecute()}>
                    Confirmar reserva (piloto)
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setPending(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-md border border-border p-3">
            <h4 className="text-sm font-semibold">2. Consultar estado de pagamento e aprovação</h4>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 space-y-1">
                <Label htmlFor="kiesse-client-lookup">Número da reserva</Label>
                <input
                  id="kiesse-client-lookup"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  inputMode="numeric"
                  value={lookupBookingId}
                  disabled={busy}
                  placeholder="Ex.: 1000085"
                  onChange={(e) => setLookupBookingId(e.target.value)}
                />
              </div>
              <Button type="button" variant="outline" size="sm" disabled={busy || !validLookupId} onClick={() => void handlePaymentStatus()}>
                Consultar estado
              </Button>
            </div>

            {paymentView && (
              <div className="space-y-1 rounded-md border border-border bg-muted/30 p-3 text-sm">
                <p className="font-semibold">Reserva #{paymentView.booking_id}</p>
                <p>Aprovação: {APPROVAL_LABELS[paymentView.approval]}</p>
                <p>Pagamento: {paymentView.payment === 'paid' ? 'Pago' : 'Por pagar'}</p>
                <p>Montante: {formatAoa(paymentView.amount_minor)}</p>
                <p>
                  Referência Multicaixa:{' '}
                  {paymentView.has_reference
                    ? 'Emitida pela Mbanji (após aprovação)'
                    : 'Não emitida (só disponível após aprovação do parceiro)'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Pipeline Kiesse Clientes:{' '}
                  {paymentView.pipeline_sync ?? (pipelineSyncEnabled ? 'activo' : 'desactivado')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {statusMessage && (
        <p role="status" className="text-sm text-foreground">
          {statusMessage}
        </p>
      )}
    </section>
  );
}
