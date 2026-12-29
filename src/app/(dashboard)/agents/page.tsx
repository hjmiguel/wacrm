'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bot, Sparkles, Settings2, BarChart3 } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AiPlayground } from '@/components/agents/ai-playground';
import { KiesseClientBookingPanel } from '@/components/agents/kiesse-client-booking-panel';
import { KiesseSalesFollowupPanel } from '@/components/agents/kiesse-sales-followup-panel';
import { KiesseAgentReplyPanel } from '@/components/agents/kiesse-agent-reply-panel';
import { KiesseOperationsPanel } from '@/components/agents/kiesse-operations-panel';
import { AiUsageCard } from '@/components/agents/ai-usage';
import { AiConfig } from '@/components/settings/ai-config';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

type Tab = 'playground' | 'setup' | 'usage';

type KiesseProfile = 'clientes' | 'parceiros';
interface KiesseAgentProfile {
  profile_key: KiesseProfile;
  display_name: string;
  phone: string;
  instructions: string;
  mode: 'test';
}

function LiveDecisionPanel({ authenticated, busy: readBusy }: { authenticated: boolean; busy: boolean }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [booking, setBooking] = useState('')
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState<{ ticket: string; booking_id: number; decision: 'confirmar' | 'recusar'; lines: string[] } | null>(null)
  useEffect(() => {
    let cancelled = false
    void fetch('/api/ai/kiesse-decisions', { cache: 'no-store' }).then(r => r.json()).then(d => { if (!cancelled) setEnabled(d.enabled === true) }).catch(() => {})
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    if (!authenticated) { setPending(null); setBooking('') }
  }, [authenticated])
  useEffect(() => {
    if (!pending) return
    const timer = window.setTimeout(() => { setPending(null); setStatus('A confirmação expirou. Consulte a reserva antes de preparar outra.') }, 180_000)
    return () => window.clearTimeout(timer)
  }, [pending])
  const canPrepare = authenticated && !busy && !readBusy && /^[1-9]\d*$/.test(booking) && Number.isSafeInteger(Number(booking))
  async function request(action: 'prepare' | 'execute', args: Record<string, unknown>) {
    const response = await fetch('/api/ai/kiesse-decisions', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, args }) })
    return response.json()
  }
  async function prepare(decision: 'confirmar' | 'recusar') {
    if (!canPrepare || pending) return
    setBusy(true); setStatus('')
    try {
      const d = await request('prepare', { booking_id: Number(booking), decision })
      if (d.state === 'prepared' && typeof d.ticket === 'string' && d.booking_id === Number(booking) && d.decision === decision && Array.isArray(d.lines) && d.lines.every((l: unknown) => typeof l === 'string')) {
        setPending({ ticket: d.ticket, booking_id: d.booking_id, decision, lines: d.lines })
      } else setStatus(d.state === 'authentication_required' ? 'Sessão expirada. Autentique-se novamente.' : 'Não foi possível preparar a decisão. Consulte o estado da reserva.')
    } catch { setStatus('Não foi possível preparar a decisão.') } finally { setBusy(false) }
  }
  async function execute() {
    if (!pending || !authenticated || busy || readBusy) return
    const p = pending; setPending(null); setBusy(true); setStatus('')
    try {
      const d = await request('execute', { ticket: p.ticket, confirmed: true })
      if (d.state === 'decided' && d.booking_id === p.booking_id && d.decision === (p.decision === 'confirmar' ? 'approved' : 'rejected')) setStatus('Decisão registada na Mbanji. As notificações seguem o circuito existente.')
      else setStatus('Não foi possível confirmar o resultado. Consulte o estado da reserva antes de tentar outra operação.')
    } catch { setStatus('Resultado incerto. Consulte o estado da reserva; não repita o pedido.') } finally { setBusy(false) }
  }
  if (!enabled) return null
  return <section className="space-y-2 rounded-md border border-border p-3" aria-label="Decisão efectiva do piloto">
    <h4 className="font-semibold text-sm">Decisão efectiva — piloto</h4>
    <p className="text-xs text-muted-foreground">Altera uma reserva na Mbanji. A confirmação final é obrigatória; o CRM não envia notificações directamente.</p>
    <Label htmlFor="kiesse-real-booking">Número da reserva</Label>
    <input id="kiesse-real-booking" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" inputMode="numeric" maxLength={16} value={booking} disabled={!authenticated || busy || readBusy || !!pending} onChange={e => setBooking(e.target.value)} />
    {!pending && <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={!canPrepare} onClick={() => void prepare('confirmar')}>Preparar confirmação</Button>
      <Button type="button" variant="outline" size="sm" disabled={!canPrepare} onClick={() => void prepare('recusar')}>Preparar recusa</Button>
    </div>}
    {pending && <div className="space-y-2 rounded border border-border p-3">
      <p className="font-semibold text-sm">Reserva #{pending.booking_id} — {pending.decision === 'confirmar' ? 'Confirmar disponibilidade' : 'Recusar disponibilidade'}</p>
      {pending.lines.map((line,i) => <p key={i} className="text-sm">{line}</p>)}
      <p className="text-xs text-muted-foreground">Esta decisão é real. Após confirmação, o fluxo comercial existente poderá gerar referência e notificações. Válida por três minutos.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={pending.decision === 'recusar' ? 'destructive' : 'default'} disabled={!authenticated || busy || readBusy} onClick={() => void execute()}>{pending.decision === 'confirmar' ? 'Confirmar efectivamente' : 'Recusar efectivamente'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setPending(null)}>Cancelar</Button>
      </div>
    </div>}
    {status && <p role="status" className="text-sm">{status}</p>}
  </section>
}

function PartnerConnectionTest() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [selected, setSelected] = useState('');
  const [question, setQuestion] = useState('');
  const [bookingId, setBookingId] = useState('');
  const validBookingId = /^[1-9]\d*$/.test(bookingId) && Number.isSafeInteger(Number(bookingId));
  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setTimeout(() => {
      setAuthenticated(false);
      setLines([]);
      setBookingId('');
      setStatus('Verifique novamente a sessão do piloto.');
    }, 60_000);
    return () => window.clearTimeout(timer);
  }, [authenticated, selected]);
  async function run(query = 'status', label = '', message?: string, preview?: { booking_id: number; decisao: 'confirmar' | 'recusar' }) {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    setAuthenticated(false);
    setLines([]);
    setSelected(label);
    try {
      const response = await fetch('/api/ai/kiesse-profiles', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preview ? { preview } : message ? { message } : { query }),
      });
      const data = await response.json();
      if (!response.ok) { setStatus(data.error || 'Não foi possível consultar. Aguarde um minuto.'); return; }
      const active = ['connected', 'unsupported', 'ai_unavailable', 'preview_unavailable'].includes(data.state) && data.authenticated === true;
      setAuthenticated(active);
      setStatus(data.state === 'connected'
        ? 'API ligada (só leitura). Sessão do piloto: ' + (active ? 'activa.' : 'não autenticada.')
        : data.state === 'authentication_required' ? 'Sessão não autenticada ou expirada. Confirme a identidade pelo WhatsApp Parceiros.'
        : data.state === 'unsupported' ? 'Neste teste posso consultar reservas, anúncios e receitas do mês. Não posso alterar dados.'
        : data.state === 'ai_unavailable' ? 'Motor de IA indisponível. Use os botões de consulta.'
        : data.state === 'preview_unavailable' ? 'Simulação ainda não disponível no servidor Mbanji.'
        : data.state === 'disabled' ? 'API desactivada no servidor.'
        : data.state === 'not_allowed' ? 'Canal ou conta não autorizados.'
        : 'Consulta indisponível.');
      if (active && Array.isArray(data.lines) && data.lines.every((line: unknown) => typeof line === 'string')) setLines(data.lines);
    } catch {
      setStatus('Não foi possível consultar. Aguarde um minuto e tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  const queries = [
    ['pendentes', 'Reservas pendentes'], ['confirmadas', 'Reservas confirmadas'],
    ['recentes', 'Reservas recentes'], ['anuncios', 'Meus anúncios'], ['receitas', 'Receitas do mês'],
  ];
  return <section className="space-y-3 rounded-lg border border-border p-3" aria-label="Diagnóstico do piloto">
    <h4 className="text-sm font-semibold">Ligação operacional — piloto</h4>
    <p className="text-xs text-muted-foreground">Consultas reais da conta piloto, só leitura. A IA selecciona a ferramenta, sem receber os dados devolvidos. Não envia WhatsApp nem altera reservas.</p>
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void run()}>{busy ? 'A verificar…' : 'Testar ligação ao piloto'}</Button>
    {status && <p role="status" className="text-sm text-foreground">{status}</p>}
    <div className="flex flex-wrap gap-2">
      {queries.map(([query, label]) => <Button key={query} type="button" variant="outline" size="sm" disabled={busy || !authenticated} onClick={() => void run(query, label)}>{label}</Button>)}
    </div>
    <div className="space-y-2 border-t border-border pt-3">
      <Label htmlFor="kiesse-pilot-question">Perguntar à Kiesse Parceiros</Label>
      <Textarea id="kiesse-pilot-question" rows={2} maxLength={400} value={question}
        onChange={(e) => setQuestion(e.target.value)} disabled={busy || !authenticated}
        placeholder="Ex.: Quais são as minhas reservas pendentes?" />
      <p className="text-xs text-muted-foreground">Não introduza códigos, contactos ou credenciais. A pergunta é enviada ao motor de IA configurado para identificar a consulta.</p>
      <Button type="button" size="sm" disabled={busy || !authenticated || !question.trim()} onClick={() => { const message = question.trim(); setQuestion(''); void run('status', 'Resposta operacional', message); }}>Consultar com IA</Button>
    </div>
    <div className="space-y-2 border-t border-border pt-3">
      <Label htmlFor="kiesse-pilot-booking">Simular decisão de uma reserva</Label>
      <p className="text-xs text-muted-foreground">Verifica a identidade, propriedade, estado e prazo no servidor. Só simulação; não confirma nem recusa reservas.</p>
      <input id="kiesse-pilot-booking" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" inputMode="numeric" autoComplete="off" maxLength={16} value={bookingId} placeholder="Número da reserva" disabled={busy || !authenticated} onChange={(e) => setBookingId(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy || !authenticated || !validBookingId} onClick={() => void run('status', 'Simular confirmação', undefined, { booking_id: Number(bookingId), decisao: 'confirmar' })}>Simular confirmação</Button>
        <Button type="button" variant="outline" size="sm" disabled={busy || !authenticated || !validBookingId} onClick={() => void run('status', 'Simular recusa', undefined, { booking_id: Number(bookingId), decisao: 'recusar' })}>Simular recusa</Button>
      </div>
    </div>
    <LiveDecisionPanel authenticated={authenticated} busy={busy} />
    {!authenticated && <p className="text-xs text-muted-foreground">Confirme a identidade no WhatsApp +244 931 795 050 e teste a ligação para desbloquear as consultas.</p>}
    {lines.length > 0 && <div className="space-y-2 rounded-md bg-muted/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <h5 className="text-sm font-semibold">{selected}</h5>
        <Button type="button" variant="ghost" size="sm" onClick={() => setLines([])}>Limpar</Button>
      </div>
      {lines.map((line, index) => <div key={index} className="whitespace-pre-wrap break-words rounded border border-border bg-background p-2 text-sm">{line}</div>)}
    </div>}
  </section>;
}

export default function AgentsPage() {
  const t = useTranslations('Agents');
  const { accountRole, accountId } = useAuth();
  const canViewUsage = accountRole ? canEditSettings(accountRole) : false;
  const [tab, setTab] = useState<Tab>('playground');
  const [decided, setDecided] = useState(false);
  const [profile, setProfile] = useState<KiesseProfile | undefined>(undefined);
  const [profiles, setProfiles] = useState<KiesseAgentProfile[]>([]);
  const [profilesAccount, setProfilesAccount] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState<KiesseProfile | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<KiesseProfile, string>>>({});
  const visibleProfiles = profilesAccount === accountId ? profiles : [];
  const activeProfile = visibleProfiles.some((p) => p.profile_key === profile) ? profile : undefined;

  useEffect(() => {
    let cancelled = false;
    if (!accountId) return;
    void (async () => {
      try {
        const res = await fetch('/api/ai/kiesse-profiles', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled || !Array.isArray(data.profiles)) return;
        setProfiles(data.profiles);
        setProfilesAccount(accountId);
        setDrafts(Object.fromEntries(data.profiles.map((p: KiesseAgentProfile) => [p.profile_key, p.instructions])));
      } catch { /* General account configuration remains available. */ }
    })();
    return () => { cancelled = true; };
  }, [accountId]);

  const saveProfile = async (agent: KiesseAgentProfile) => {
    const instructions = drafts[agent.profile_key]?.trim();
    if (!instructions || savingProfile || profilesAccount !== accountId) return;
    setSavingProfile(agent.profile_key);
    try {
      const res = await fetch('/api/ai/kiesse-profiles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_key: agent.profile_key, instructions }),
      });
      if (!res.ok) throw new Error('Não foi possível guardar as instruções.');
      const data = await res.json();
      setProfiles((old) => old.map((p) => p.profile_key === agent.profile_key ? data.profile : p));
      setDrafts((old) => ({ ...old, [agent.profile_key]: data.profile.instructions }));
      toast.success(`${agent.display_name}: configuração guardada.`);
    } catch {
      toast.error('Não foi possível guardar a configuração do agente.');
    } finally {
      setSavingProfile(null);
    }
  };

  // Land first-time users on Setup, returning users on the Playground.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/ai/config');
        const data = await res.json().catch(() => ({}));
        if (!cancelled) setTab(data?.configured ? 'playground' : 'setup');
      } catch {
        if (!cancelled) setTab('setup');
      } finally {
        if (!cancelled) setDecided(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <div className="flex items-center gap-2">
        <Bot className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t('title')}
        </h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {t('description')}
      </p>

      {visibleProfiles.length > 0 && <section className="mt-6" aria-label="Perfis Kiesse">
        <h2 className="text-lg font-semibold text-foreground">Kiesse — agentes da conta</h2>
        <p className="mt-1 text-sm text-muted-foreground">Cada agente tem instruções próprias. Ambos usam a chave e o modelo da conta. O WhatsApp continua desactivado no CRM. A ligação operacional pode ser verificada separadamente.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {visibleProfiles.map((agent) => {
            const id = agent.profile_key;
            return (
              <button key={id} type="button" aria-pressed={activeProfile === id}
                onClick={() => { setProfile(id); setTab('playground'); }}
                className={`rounded-xl border p-4 text-left transition-colors hover:bg-muted ${activeProfile === id ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}>
                <span className="block text-base font-semibold text-foreground">{agent.display_name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{agent.phone}</span>
                <span className="mt-2 block text-sm text-foreground">{id === 'clientes' ? 'Pesquisa, reservas, pagamentos e atendimento.' : 'Disponibilidade, reservas, anúncios e receitas.'}</span>
                <span className="mt-3 inline-flex rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">Testar · WhatsApp desactivado</span>
              </button>
            );
          })}
        </div>
        {activeProfile && <button type="button" className="mt-3 text-sm text-primary underline" onClick={() => { setProfile(undefined); setTab('playground'); }}>Voltar ao agente geral</button>}
      </section>}

      {decided && (
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as Tab)}
          className="mt-6"
        >
          <TabsList>
            <TabsTrigger value="playground">
              <Sparkles className="mr-1.5 h-4 w-4" /> {t('tabPlayground')}
            </TabsTrigger>
            <TabsTrigger value="setup">
              <Settings2 className="mr-1.5 h-4 w-4" /> {t('tabSetup')}
            </TabsTrigger>
            {canViewUsage && (
              <TabsTrigger value="usage">
                <BarChart3 className="mr-1.5 h-4 w-4" /> {t('tabUsage')}
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="playground" className="mt-4 space-y-4">
            {activeProfile === 'parceiros' && canViewUsage && <PartnerConnectionTest key={accountId ?? 'no-account'} />}
            {activeProfile === 'clientes' && canViewUsage && <KiesseClientBookingPanel key={accountId ?? 'no-account'} />}
            {activeProfile === 'parceiros' && <p className="text-xs text-muted-foreground">A conversa abaixo é exclusivamente de simulação; use a ligação operacional acima para dados reais do piloto.</p>}
            <AiPlayground key={`${accountId ?? 'no-account'}:${activeProfile ?? 'general'}`} profile={activeProfile} onGoToSetup={() => setTab('setup')} />
          </TabsContent>

          <TabsContent value="setup" className="mt-4">
            {canViewUsage && <KiesseAgentReplyPanel key={accountId ?? 'no-account'} />}
            {visibleProfiles.length > 0 && (
              <section aria-label="Configuração independente dos agentes" className="mb-6 space-y-4">
                <h2 className="text-lg font-semibold text-foreground">Configuração dos agentes Kiesse</h2>
                <p className="text-sm text-muted-foreground">Instruções guardadas separadamente na sua conta. WhatsApp desactivado; use a Área de testes para validar o comportamento.</p>
                {visibleProfiles.map((agent) => (
                  <div key={agent.profile_key} className="space-y-3 rounded-xl border border-border bg-card p-4">
                    <div><h3 className="font-semibold">{agent.display_name}</h3><p className="text-sm text-muted-foreground">{agent.phone} · Modo de teste</p></div>
                    <Label htmlFor={`prompt-${agent.profile_key}`}>Instruções do agente</Label>
                    <Textarea id={`prompt-${agent.profile_key}`} rows={8} maxLength={12000}
                      value={drafts[agent.profile_key] ?? agent.instructions}
                      disabled={!canViewUsage || savingProfile !== null}
                      onChange={(e) => setDrafts((old) => ({ ...old, [agent.profile_key]: e.target.value }))} />
                    {agent.profile_key === 'parceiros' && canViewUsage && <PartnerConnectionTest key={accountId ?? 'no-account'} />}
                    {agent.profile_key === 'clientes' && canViewUsage && <KiesseClientBookingPanel key={accountId ?? 'no-account'} />}
                    {agent.profile_key === 'clientes' && canViewUsage && <KiesseSalesFollowupPanel key={`sf-${accountId ?? 'no-account'}`} />}
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" disabled={!canViewUsage || savingProfile !== null || !drafts[agent.profile_key]?.trim() || drafts[agent.profile_key]?.trim() === agent.instructions}
                        onClick={() => void saveProfile(agent)}>{savingProfile === agent.profile_key ? 'A guardar…' : `Guardar ${agent.display_name}`}</Button>
                      <Button type="button" variant="outline" onClick={() => { setProfile(agent.profile_key); setTab('playground'); }}>Testar agente</Button>
                    </div>
                  </div>
                ))}
              </section>
            )}
            <AiConfig />
          </TabsContent>

          {canViewUsage && (
            <TabsContent value="usage" className="mt-4 space-y-6">
              <KiesseOperationsPanel />
              <AiUsageCard />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}
