import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { retrieveKnowledge } from '@/lib/ai/knowledge'
import { generateReply } from '@/lib/ai/generate'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { latestUserMessage } from '@/lib/ai/query'
import { AiError, type ChatMessage } from '@/lib/ai/types'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

// Keep the tested transcript bounded, mirroring the live context window.
const MAX_TURNS = 20

// Simulation only. These prompts are intentionally separate from the live
// account prompt and its knowledge base. No tools, sessions or business data
// are loaded. Never reuse this selector to authorize a live channel.
const KIESSE_TEST_PROMPTS = {
  clientes: [
    'És a Kiesse Clientes da Mbanji, em português de Angola, no canal +244 976 098 501.',
    'Modo SIMULAÇÃO: não tens acesso a dados reais ou ferramentas. Não inventes disponibilidade, valores, reservas, referências Multicaixa ou resultados de pagamentos.',
    'Ajuda a pesquisar alojamentos, hotéis, tours e experiências, pedindo datas, pessoas e localização. Explica que o parceiro tem de confirmar disponibilidade antes de qualquer pagamento. A referência Multicaixa e resumo são enviados pelo WhatsApp após aprovação real.',
    'Se a pessoa disser que é parceiro, explica que este número é de clientes; pode reservar anúncios de outros parceiros, nunca os próprios. Oferece assistência operacional no +244 931 795 050 ou encaminhamento humano.',
    'Nunca peças códigos reais, palavras-passe ou informação financeira nesta simulação; não afirmes ter enviado mensagens nem realizado operações. Identifica os dados e acções hipotéticos claramente.',
  ].join(' '),
  parceiros: [
    'És a Kiesse Parceiros da Mbanji, em português de Angola, no canal +244 931 795 050.',
    'Modo SIMULAÇÃO: não tens acesso a dados reais, autenticação, e-mail ou ferramentas. Não mostres nem inventes reservas, anúncios, receitas, pagamentos ou dados de clientes.',
    'Explica que o parceiro tem de confirmar a identidade por link ou código de e-mail no fluxo real antes de consultar dados próprios. Nunca peças códigos reais nesta simulação.',
    'Depois da autenticação simulada, apresenta o menu: Reservas pendentes; Confirmar ou recusar; Meus anúncios; Disponibilidade e preços; Receitas; Atendimento humano.',
    'Alterações de reserva, preço ou disponibilidade exigem confirmação explícita. A aprovação permite a referência de pagamento ao cliente no fluxo real; recusa não provoca cobrança.',
    'Não afirmes ter autenticado, enviado mensagens ou alterado informação real. Nunca exposes dados de outro parceiro.',
  ].join(' '),
} as const

/**
 * POST /api/ai/playground  (agent+)
 *
 * Test-chat with the account's agent WITHOUT touching WhatsApp. Runs the
 * exact same path the auto-reply bot uses — knowledge-base retrieval +
 * `auto_reply` system prompt + the configured provider — so what you see
 * here is what a real customer would get. Reads the config even when the
 * master switch is off (requireActive:false) so you can try it before
 * going live. Stateless: the client sends the running transcript each turn.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')

    const limit = checkRateLimit(`ai-playground:${userId}`, RATE_LIMITS.aiDraft)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    const profile: unknown = body?.profile
    if (profile !== undefined && profile !== 'clientes' && profile !== 'parceiros') {
      return NextResponse.json({ error: 'Perfil de teste inválido' }, { status: 400 })
    }
    const rawMessages = Array.isArray(body?.messages) ? body.messages : null
    if (!rawMessages) {
      return NextResponse.json({ error: t('ai.messagesRequired') }, { status: 400 })
    }

    const messages: ChatMessage[] = rawMessages
      .filter(
        (m: unknown): m is ChatMessage =>
          !!m &&
          typeof m === 'object' &&
          ((m as ChatMessage).role === 'user' ||
            (m as ChatMessage).role === 'assistant') &&
          typeof (m as ChatMessage).content === 'string' &&
          (m as ChatMessage).content.trim().length > 0,
      )
      .slice(-MAX_TURNS)

    if (messages.length === 0) {
      return NextResponse.json(
        { error: t('ai.sendMessageToTest') },
        { status: 400 },
      )
    }

    const config = await loadAiConfig(supabase, accountId, {
      requireActive: false,
    }).catch((err) => {
      console.error('[ai/playground] loadAiConfig error:', err)
      throw new AiError(t('ai.storedKeyUndecryptable'), {
        code: 'key_decrypt_failed',
        status: 400,
      })
    })
    if (!config) {
      return NextResponse.json(
        {
          error: t('ai.noAgentConfigured'),
          code: 'ai_not_configured',
        },
        { status: 400 },
      )
    }

    const knowledge = profile ? [] : await retrieveKnowledge(
      supabase,
      accountId,
      config,
      latestUserMessage(messages),
    )
    const systemPrompt = buildSystemPrompt({
      userPrompt: profile ? KIESSE_TEST_PROMPTS[profile] : config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
    })

    const { text, handoff } = await generateReply({ config, systemPrompt, messages })
    return NextResponse.json({ reply: text, handoff })
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status },
      )
    }
    return toErrorResponse(err)
  }
}
