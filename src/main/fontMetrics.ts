// Métricas verticais da fonte, lidas direto do TTF/OTF (sem depender do Electron).

/**
 * Altura da linha que o libass usa, em "em" da fonte: (usWinAscent + usWinDescent) / unitsPerEm.
 * O libass escala a fonte pra essa altura caber no tamanho pedido, enquanto o navegador usa o em;
 * sem compensar, a legenda sai menor no vídeo do que no preview (Montserrat ≈ 1,56×).
 */
export function readLineRatio(data: Buffer): number {
  try {
    const numTables = data.readUInt16BE(4)
    let head = -1
    let os2 = -1
    let hhea = -1
    for (let i = 0; i < numTables; i++) {
      const rec = 12 + i * 16
      const tag = data.toString('latin1', rec, rec + 4)
      const off = data.readUInt32BE(rec + 8)
      if (tag === 'head') head = off
      else if (tag === 'OS/2') os2 = off
      else if (tag === 'hhea') hhea = off
    }
    if (head < 0) return 1.2
    const upm = data.readUInt16BE(head + 18)
    if (!upm) return 1.2
    if (os2 >= 0) {
      const sum = data.readInt16BE(os2 + 74) + data.readInt16BE(os2 + 76)
      if (sum > 0) return sum / upm
    }
    if (hhea >= 0) {
      const sum = data.readInt16BE(hhea + 4) - data.readInt16BE(hhea + 6)
      if (sum > 0) return sum / upm
    }
  } catch {
    // tabela curta/corrompida
  }
  return 1.2
}
