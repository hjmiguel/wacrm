'use client';

import { Suspense, useMemo, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/hooks/use-theme';
import { SettingsRail } from '@/components/settings/settings-rail';
import { SettingsOverview } from '@/components/settings/settings-overview';
import { ProfileForm } from '@/components/settings/profile-form';
import { SecurityPanel } from '@/components/settings/security-panel';
import { AppearancePanel } from '@/components/settings/appearance-panel';
import { CheckCircle2, AlertTriangle, RotateCcw, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { WhatsAppConfig } from '@/components/settings/whatsapp-config';
import { TemplateManager } from '@/components/settings/template-manager';
import { QuickRepliesManager } from '@/components/settings/quick-replies-manager';
import { FieldsAndTagsPanel } from '@/components/settings/fields-and-tags-panel';
import { DealsSettings } from '@/components/settings/deals-settings';
import { InboxSettings } from '@/components/settings/inbox-settings';
import { MembersTab } from '@/components/settings/members-tab';
import { ApiKeysSettings } from '@/components/settings/api-keys-settings';
import {
  resolveSection,
  type SettingsSection,
} from '@/components/settings/settings-sections';

// `useSearchParams` opts this page out of static prerendering unless it
// sits under a Suspense boundary. Without one, the production build hits
// the "missing Suspense with CSR bailout" error and the whole page bails
// to client-side rendering — shipping a settings screen whose rail never
// wires up its click handlers. You land on the section the URL carried
// (the account-menu Settings link points at `?tab=whatsapp`) and can't
// navigate away. Mirror the login/signup split: a thin wrapper supplies
// the boundary; the inner component reads the query string.
export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsPageInner />
    </Suspense>
  );
}

function SettingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { defaultCurrency } = useAuth();
  const { mode } = useTheme();
  const t = useTranslations('Settings');

  // The URL (`?tab=`) is the single source of truth for the active
  // section — deep-linkable, and it keeps the existing links in the
  // app sidebar/header working. Legacy tab values (tags, custom-fields)
  // resolve onto their new home; unknown/empty → the Overview landing.
  const section = resolveSection(searchParams.get('tab'));

  const go = (next: SettingsSection) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/settings?${params.toString()}`, { scroll: false });
  };

  // Cheap, fetch-free rail hints. The Overview landing carries the
  // full live status/counts; the rail just surfaces the two that are
  // already in context.
  const hints: Partial<Record<SettingsSection, ReactNode>> = useMemo(
    () => ({
      appearance: mode.charAt(0).toUpperCase() + mode.slice(1),
      deals: defaultCurrency,
    }),
    [mode, defaultCurrency],
  );

  const panel: Record<SettingsSection, ReactNode> = {
    overview: <SettingsOverview onSelect={go} />,
    profile: <ProfileForm />,
    security: <SecurityPanel />,
    appearance: <AppearancePanel />,
    whatsapp: <ChannelWhatsAppConfig />,
    templates: <TemplateManager />,
    'quick-replies': <QuickRepliesManager />,
    fields: <FieldsAndTagsPanel />,
    inbox: <InboxSettings />,
    deals: <DealsSettings />,
    members: <MembersTab />,
    api: <ApiKeysSettings />,
  };

  return (
    <div>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t('pageTitle')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('pageDesc')}
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)] lg:items-start">
        <SettingsRail active={section} onSelect={go} hints={hints} />
        <div className="min-w-0">{panel[section]}</div>
      </div>
    </div>
  );
}

type MirrorChannel = {
  phone_number_id: string;
  label: string;
  phone: string | null;
  agent: string | null;
  profile_mode: string | null;
  enabled: boolean;
  routing_ready: boolean;
  receipts: number;
};

type ChannelDiagnostic = { mode: 'direct' | 'mirror'; channels: MirrorChannel[] };

function ChannelWhatsAppConfig() {
  const { accountId, loading, profileLoading } = useAuth();
  const [result, setResult] = useState<{ accountId: string; data: ChannelDiagnostic } | null>(null);
  const [failedAccount, setFailedAccount] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!accountId || loading || profileLoading) return;
    const controller = new AbortController();
    fetch('/api/kiesse/mirror', { cache: 'no-store', signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error('diagnostic unavailable');
        const data: ChannelDiagnostic = await res.json();
        if (data.mode !== 'direct' && data.mode !== 'mirror') throw new Error('invalid diagnostic');
        if (!controller.signal.aborted) {
          setResult({ accountId, data });
          setFailedAccount(null);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setFailedAccount(accountId); });
    return () => controller.abort();
  }, [accountId, loading, profileLoading, revision]);

  function refresh() {
    setResult(null);
    setFailedAccount(null);
    setRevision(n => n + 1);
  }

  if (loading || profileLoading || !accountId) return <Loader2 className="size-5 animate-spin" />;
  if (failedAccount === accountId) return (
    <Alert>
      <AlertTitle>Diagnóstico da conexão indisponível</AlertTitle>
      <AlertDescription>Por segurança, a configuração directa fica oculta até confirmar o tipo de integração.</AlertDescription>
      <Button className="mt-3" variant="outline" onClick={refresh}>Tentar novamente</Button>
    </Alert>
  );
  if (!result || result.accountId !== accountId) return <Loader2 className="size-5 animate-spin" />;
  if (result.data.mode === 'direct') return <WhatsAppConfig key={accountId} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Conexões WhatsApp</h2>
          <p className="text-sm text-muted-foreground">Canais da empresa · supervisão e histórico</p>
        </div>
        <Button variant="outline" onClick={refresh}><RotateCcw className="mr-2 size-4" /> Actualizar diagnóstico</Button>
      </div>
      <Alert>
        <CheckCircle2 className="size-4" />
        <AlertTitle>Envio exclusivo pela Mbanji</AlertTitle>
        <AlertDescription>O CRM recebe o histórico. O envio directo, os agentes em produção e as automações de envio continuam bloqueados nesta fase para evitar duplicação.</AlertDescription>
      </Alert>
      <div className="grid gap-4 xl:grid-cols-2">
        {result.data.channels.map(channel => {
          const ready = channel.enabled && channel.routing_ready;
          return (
            <Card key={channel.phone_number_id}>
              <CardHeader>
                <CardTitle>{channel.agent || channel.label || 'Canal WhatsApp'}</CardTitle>
                <CardDescription>{channel.phone || channel.label || 'Número por associar'}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2 items-center text-sm font-medium">
                  {ready ? <CheckCircle2 className="size-4 text-emerald-500" /> : <AlertTriangle className="size-4 text-amber-500" />}
                  {ready ? 'Espelhamento configurado' : 'Espelhamento indisponível'}
                </div>
                <dl className="space-y-2 text-sm">
                  <div><dt className="text-muted-foreground">Phone Number ID</dt><dd className="font-mono break-all">{channel.phone_number_id}</dd></div>
                  <div><dt className="text-muted-foreground">Mensagens únicas registadas</dt><dd>{channel.receipts.toLocaleString('pt-PT')}</dd></div>
                  <div><dt className="text-muted-foreground">Agente no CRM</dt><dd>{channel.agent ? channel.agent + (channel.profile_mode === 'test' ? ' · teste' : '') : 'Sem associação confirmada'}</dd></div>
                  <div><dt className="text-muted-foreground">Envio directo Meta / CRM</dt><dd>Desactivado</dd></div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Link className="text-sm text-primary underline" href="/agents">Editar agentes</Link>
                  <Link className="text-sm text-primary underline" href="/inbox">Caixa de entrada</Link>
                  <Link className="text-sm text-primary underline" href="/pipelines">Pipelines</Link>
                  <Link className="text-sm text-primary underline" href="/flows">Fluxos</Link>
                  <Link className="text-sm text-primary underline" href="/automations">Automações</Link>
                  <Link className="text-sm text-primary underline" href="/settings?tab=templates">Modelos</Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {result.data.channels.length === 0 && <Alert><AlertTitle>Nenhum canal registado</AlertTitle><AlertDescription>Rever o registo de canais no servidor; o envio directo continua bloqueado.</AlertDescription></Alert>}
      <p className="text-xs text-muted-foreground">O diagnóstico confirma a configuração do espelhamento e os registos recebidos; não testa a disponibilidade da Meta nem envia mensagens.</p>
    </div>
  );
}

