'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bot, Sparkles, Settings2, BarChart3 } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AiPlayground } from '@/components/agents/ai-playground';
import { AiUsageCard } from '@/components/agents/ai-usage';
import { AiConfig } from '@/components/settings/ai-config';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';

type Tab = 'playground' | 'setup' | 'usage';

const KIESSE_PROFILES = {
  clientes: {
    name: 'Kiesse Clientes',
    phone: '+244 976 098 501',
    description: 'Pesquisa, reservas, pagamentos e atendimento ao cliente.',
  },
  parceiros: {
    name: 'Kiesse Parceiros',
    phone: '+244 931 795 050',
    description: 'Disponibilidade, pedidos de reserva, anúncios e receitas.',
  },
} as const;
type KiesseProfile = keyof typeof KIESSE_PROFILES;

export default function AgentsPage() {
  const t = useTranslations('Agents');
  const { accountRole } = useAuth();
  const canViewUsage = accountRole ? canEditSettings(accountRole) : false;
  const [tab, setTab] = useState<Tab>('playground');
  const [decided, setDecided] = useState(false);
  const [profile, setProfile] = useState<KiesseProfile | undefined>(undefined);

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

      <section className="mt-6" aria-label="Perfis Kiesse">
        <h2 className="text-lg font-semibold text-foreground">Kiesse — perfis de teste</h2>
        <p className="mt-1 text-sm text-muted-foreground">Sem ligação ao WhatsApp ou aos dados de reservas. A IA partilha a chave da conta; as conversas de teste são separadas.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(Object.keys(KIESSE_PROFILES) as KiesseProfile[]).map((id) => {
            const agent = KIESSE_PROFILES[id];
            return (
              <button key={id} type="button" aria-pressed={profile === id}
                onClick={() => { setProfile(id); setTab('playground'); }}
                className={`rounded-xl border p-4 text-left transition-colors hover:bg-muted ${profile === id ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}>
                <span className="block text-base font-semibold text-foreground">{agent.name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{agent.phone}</span>
                <span className="mt-2 block text-sm text-foreground">{agent.description}</span>
                <span className="mt-3 inline-flex rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">Testar · WhatsApp desactivado</span>
              </button>
            );
          })}
        </div>
        {profile && <button type="button" className="mt-3 text-sm text-primary underline" onClick={() => { setProfile(undefined); setTab('playground'); }}>Voltar ao agente geral</button>}
      </section>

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

          <TabsContent value="playground" className="mt-4">
            <AiPlayground key={profile ?? 'general'} profile={profile} onGoToSetup={() => setTab('setup')} />
          </TabsContent>

          <TabsContent value="setup" className="mt-4">
            <AiConfig />
          </TabsContent>

          {canViewUsage && (
            <TabsContent value="usage" className="mt-4">
              <AiUsageCard />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}
