// Quando um corte (e um vídeo inteiro) já foi postado: a borda verde no Revisar e na tela
// inicial mostra o que já saiu e, no vídeo, que o bruto pode ser apagado.

import type { Post } from './types'

/**
 * O post já saiu do app: publicado, rascunho entregue no TikTok ou já enviado e agendado no
 * próprio YouTube (o vídeo está lá; o app não precisa mais do arquivo).
 */
export function postDone(p: Pick<Post, 'status' | 'remoteId'>): boolean {
  return p.status === 'posted' || p.status === 'draft' || (p.status === 'scheduled' && !!p.remoteId)
}

/** Corte com tudo postado: tem pelo menos um post e nenhum esperando ou com falha (cancelado não conta). */
export function clipPosted(posts: Pick<Post, 'status' | 'remoteId'>[]): boolean {
  const live = posts.filter((p) => p.status !== 'canceled')
  return live.length > 0 && live.every(postDone)
}
