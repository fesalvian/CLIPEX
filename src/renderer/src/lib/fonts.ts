import type { FontInfo } from '@shared/types'
import { mediaUrl } from '../api'

const loaded = new Set<string>()
const ratios = new Map<string, number>()

/**
 * Registra no navegador as fontes do app e as importadas, com o mesmo nome de família
 * que o libass usa no render. Assim o preview mostra a fonte que vai sair no vídeo.
 */
export async function loadFontFaces(fonts: FontInfo[]): Promise<void> {
  for (const f of fonts) ratios.set(f.family.toLowerCase(), f.lineRatio)
  await Promise.all(
    fonts.map(async (f) => {
      const key = `${f.family}|${f.file}`
      if (loaded.has(key)) return
      loaded.add(key)
      try {
        const face = new FontFace(f.family, `url("${mediaUrl(f.file)}")`, { weight: f.bold ? '700' : '400' })
        await face.load()
        document.fonts.add(face)
      } catch {
        loaded.delete(key)
      }
    })
  )
}

/** Pilha de fontes CSS pra uma família (com reserva se ainda não carregou). */
export function fontStack(family: string): string {
  return `"${family}", "Montserrat Caption", "Space Grotesk", sans-serif`
}

/**
 * Altura da linha igual à do libass (em "em"): com ela o preview quebra e empilha as linhas
 * do mesmo jeito que o vídeo renderizado.
 */
export function fontLineHeight(family: string): number {
  return ratios.get(family.toLowerCase()) ?? 1.2
}
