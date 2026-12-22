'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import type {
  SalesFollowupConfig,
  SalesFollowupStage,
  SalesFollowupStats,
} from '@/lib/kiesse/sales-followup';

const STAGE_LABELS: Record<SalesFollowupStage, string> = {
  opcoes_cotacao: 'Opções / cotação enviada',
  resumo_confirmacao: 'Resumo à espera de confirmação',
  qualificacao: 'Qualificação / pedido inicial',
};

export function KiesseSalesFollowupPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [config, setConfig] = useState<SalesFollowupConfig | null>(null);
  const [stats, setStats] = useState<SalesFollowupStats | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Editable form state (never hardcoded: always hydrated from mbanji.ao)
  const [enabled, setEnabled] = useState(false);
  const [pilotOnly, setPilotOnly] = useState(true);
  const [allowlist, setAllowlist] = useState('');
  const [firstDelay, setFirstDelay] = useState(5);
  const [secondDelay, setSecondDelay] = useState(24);
  const [maxReminders, setMaxReminders] = useState(2);
  const [maxAgeHours, setMaxAgeHours] = useState(24);
  const [stages, setStages] = useState<SalesFollowupStage[]>([]);
  const [template, setTemplate] = useState('');
  const [templateLang, setTemplateLang] = useState('pt_PT');
  const [textFirst, setTextFirst] = useState('');
  const [textSecond, setTextSecond] = useState('');
  const [noveltyText, setNoveltyText] = useState('');

  const hydrate = useCallback((cfg: SalesFollowupConfig, st: SalesFollowupStats) => {
    setConfig(cfg);
    setStats(st);
    setEnabled(cfg.kiesse_sales_followup_enabled);
    setPilotOnly(cfg.kiesse_sales_followup_pilot_only);
    setAllowlist(cfg.kiesse_sales_followup_pilot_allowlist);
    setFirstDelay(cfg.kiesse_sales_followup_first_delay_minutes);
    setSecondDelay(cfg.kiesse_sales_followup_second_delay_hours);
    setMaxReminders(cfg.kiesse_sales_followup_max_reminders);
    setMaxAgeHours(cfg.kiesse_sales_followup_max_age_hours);
    setStages(cfg.kiesse_sales_followup_stages);
    setTemplate(cfg.kiesse_sales_followup_template);
    setTemplateLang(cfg.kiesse_sales_followup_template_lang);
    setTextFirst(cfg.kiesse_sales_followup_text_first);
    setTextSecond(cfg.kiesse_sales_followup_text_second);
    setNoveltyText(cfg.kiesse_sales_followup_novelty_text);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setUnavailable(null);
    setFieldErrors({});
    try {
      const res = await fetch('/api/kiesse/sales-followup', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.config) {
        setUnavailable(
          res.status === 404
            ? 'Canal Clientes 501 não associado a esta conta.'
            : 'Ligação aos parâmetros de seguimento na mbanji.ao indisponível.'
        );
        return;
      }
      hydrate(data.config as SalesFollowupConfig, data.stats as SalesFollowupStats);
    } catch {
      setUnavailable('Não foi possível contactar a mbanji.ao.');
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleStage = (st: SalesFollowupStage) => {
    setStages((prev) =>
      prev.includes(st) ? prev.filter((item) => item !== st) : [...prev, st]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setFieldErrors({});
    try {
      const res = await fetch('/api/kiesse/sales-followup', {
        method: 'PATCH',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kiesse_sales_followup_enabled: enabled,
          kiesse_sales_followup_pilot_only: pilotOnly,
          kiesse_sales_followup_pilot_allowlist: allowlist,
          kiesse_sales_followup_first_delay_minutes: Number(firstDelay),
          kiesse_sales_followup_second_delay_hours: Number(secondDelay),
          kiesse_sales_followup_max_reminders: Number(maxReminders),
          kiesse_sales_followup_max_age_hours: Number(maxAgeHours),
          kiesse_sales_followup_stages: stages,
          kiesse_sales_followup_template: template,
          kiesse_sales_followup_template_lang: templateLang,
          kiesse_sales_followup_text_first: textFirst,
          kiesse_sales_followup_text_second: textSecond,
          kiesse_sales_followup_novelty_text: noveltyText,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        if (data?.errors && typeof data.errors === 'object') {
          setFieldErrors(data.errors as Record<string, string>);
        }
        toast.error('Não foi possível guardar os parâmetros de seguimento.');
        return;
      }
      if (data.config && data.stats) {
        hydrate(data.config as SalesFollowupConfig, data.stats as SalesFollowupStats);
      }
      toast.success('Parâmetros de seguimento actualizados na mbanji.ao.');
    } catch {
      toast.error('Erro de ligação ao guardar os parâmetros.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
        A carregar parâmetros do seguimento proactivo (Clientes 501)…
      </div>
    );
  }

  if (unavailable || !config) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 p-4 text-sm text-muted-foreground">
        {unavailable ?? 'Seguimento proactivo indisponível.'}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Seguimento proactivo de venda (WhatsApp Clientes 501)
          </h4>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Fonte única de verdade na mbanji.ao. O envio continua a ser executado pelo canal 501 da mbanji.ao; todas as alterações ficam auditadas.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={loading || saving} onClick={() => void load()}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Actualizar
        </Button>
      </div>

      {stats && (
        <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-background p-2.5 text-xs">
          <div>
            <span className="block text-muted-foreground">Enviados (total)</span>
            <span className="font-semibold text-foreground">{stats.sent_total}</span>
          </div>
          <div>
            <span className="block text-muted-foreground">Últimas 24 h</span>
            <span className="font-semibold text-foreground">{stats.sent_24h}</span>
          </div>
          <div>
            <span className="block text-muted-foreground">Falhas</span>
            <span className="font-semibold text-foreground">{stats.failed_total}</span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={enabled}
            disabled={saving}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>Seguimento activo</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={pilotOnly}
            disabled={saving}
            onChange={(e) => setPilotOnly(e.target.checked)}
          />
          <span>Apenas lista piloto</span>
        </label>
      </div>

      <div className="space-y-1">
        <Label htmlFor="sf-allowlist">Lista piloto (separada por vírgula; usada quando &quot;Apenas lista piloto&quot; está activo)</Label>
        <input
          id="sf-allowlist"
          className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          value={allowlist}
          disabled={saving}
          placeholder="2449XXXXXXXX"
          onChange={(e) => setAllowlist(e.target.value)}
        />
        {fieldErrors.kiesse_sales_followup_pilot_allowlist && (
          <p className="text-xs text-destructive">{fieldErrors.kiesse_sales_followup_pilot_allowlist}</p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="sf-first-delay">1.º contacto (min)</Label>
          <input
            id="sf-first-delay"
            type="number"
            min={config.bounds.first_delay_minutes[0]}
            max={config.bounds.first_delay_minutes[1]}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={firstDelay}
            disabled={saving}
            onChange={(e) => setFirstDelay(Number(e.target.value))}
          />
          {fieldErrors.kiesse_sales_followup_first_delay_minutes && (
            <p className="text-xs text-destructive">{fieldErrors.kiesse_sales_followup_first_delay_minutes}</p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="sf-second-delay">2.º contacto (horas)</Label>
          <input
            id="sf-second-delay"
            type="number"
            min={config.bounds.second_delay_hours[0]}
            max={config.bounds.second_delay_hours[1]}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={secondDelay}
            disabled={saving}
            onChange={(e) => setSecondDelay(Number(e.target.value))}
          />
          {fieldErrors.kiesse_sales_followup_second_delay_hours && (
            <p className="text-xs text-destructive">{fieldErrors.kiesse_sales_followup_second_delay_hours}</p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="sf-max-rem">Máx. lembretes</Label>
          <input
            id="sf-max-rem"
            type="number"
            min={config.bounds.max_reminders[0]}
            max={config.bounds.max_reminders[1]}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={maxReminders}
            disabled={saving}
            onChange={(e) => setMaxReminders(Number(e.target.value))}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="sf-max-age">Idade máx. (horas)</Label>
          <input
            id="sf-max-age"
            type="number"
            min={config.bounds.max_age_hours[0]}
            max={config.bounds.max_age_hours[1]}
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={maxAgeHours}
            disabled={saving}
            onChange={(e) => setMaxAgeHours(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Pontos de paragem abrangidos</Label>
        <div className="flex flex-wrap gap-4 text-xs">
          {(Object.keys(STAGE_LABELS) as SalesFollowupStage[]).map((st) => (
            <label key={st} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={stages.includes(st)}
                disabled={saving}
                onChange={() => toggleStage(st)}
              />
              <span>{STAGE_LABELS[st]}</span>
            </label>
          ))}
        </div>
        {fieldErrors.kiesse_sales_followup_stages && (
          <p className="text-xs text-destructive">{fieldErrors.kiesse_sales_followup_stages}</p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="sf-template">Template UTILITY (fora de 24 h; opcional)</Label>
          <input
            id="sf-template"
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={template}
            disabled={saving}
            placeholder="vazio = não envia fora de 24 h"
            onChange={(e) => setTemplate(e.target.value)}
          />
          {fieldErrors.kiesse_sales_followup_template && (
            <p className="text-xs text-destructive">{fieldErrors.kiesse_sales_followup_template}</p>
          )}
        </div>
        <div className="space-y-1">
          <Label htmlFor="sf-lang">Idioma do template</Label>
          <input
            id="sf-lang"
            className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            value={templateLang}
            disabled={saving}
            placeholder="pt_PT"
            onChange={(e) => setTemplateLang(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="sf-text-1">Texto personalizado do 1.º contacto (vazio = texto por omissão)</Label>
        <Textarea
          id="sf-text-1"
          rows={3}
          maxLength={config.bounds.text_max}
          value={textFirst}
          disabled={saving}
          placeholder={config.defaults.text_first_options}
          onChange={(e) => setTextFirst(e.target.value)}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="sf-text-2">Texto personalizado do 2.º contacto (vazio = texto por omissão)</Label>
        <Textarea
          id="sf-text-2"
          rows={3}
          maxLength={config.bounds.text_max}
          value={textSecond}
          disabled={saving}
          placeholder={config.defaults.text_second}
          onChange={(e) => setTextSecond(e.target.value)}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="sf-novelty">Nota/novidade adicional (opcional)</Label>
        <Textarea
          id="sf-novelty"
          rows={2}
          maxLength={config.bounds.novelty_max}
          value={noveltyText}
          disabled={saving}
          onChange={(e) => setNoveltyText(e.target.value)}
        />
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" size="sm" disabled={saving} onClick={() => void handleSave()}>
          <Save className="mr-1.5 h-3.5 w-3.5" />
          {saving ? 'A guardar…' : 'Guardar parâmetros'}
        </Button>
      </div>

      {stats && stats.recent_audit.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">
            Últimas alterações auditadas ({stats.recent_audit.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {stats.recent_audit.map((item, idx) => (
              <li key={idx} className="rounded border border-border bg-background px-2 py-1">
                <span className="font-mono">{item.setting_key}</span>: {item.old_value || '(vazio)'} →{' '}
                <span className="font-medium text-foreground">{item.new_value || '(vazio)'}</span>{' '}
                <span className="opacity-70">({item.created_at})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
