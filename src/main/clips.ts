import { randomUUID } from 'node:crypto'
import type { ClipPatch } from '@shared/ipc'
import { defaultLayout, emptyRender, MANUAL_CUT_SEC, MAX_CUT, MIN_CUT } from '@shared/defaults'
import { cutIndexAt, cutsOf, normalizeCuts, withCuts, zoomPoint } from '@shared/cuts'
import { applyDictionary, buildCuesInCuts, mergeCuesInCuts } from '@shared/subtitles'
import { clipTitle, hookTextFor } from '@shared/text'
import type { Clip, Project } from '@shared/types'
import type { Candidate } from './analysis/candidates'
import { emit } from './bus'
import { clipsRepo, projectsRepo } from './db'
import { projectSettings } from './settings'

export function newClip(project: Project, c: Candidate, number: number, origin: Clip['origin'] = 'auto'): Clip {
  return {
    id: randomUUID().slice(0, 12),
    projectId: project.id,
    number,
    origin,
    peakSec: c.peak,
    winStart: c.winStart,
    winEnd: c.winEnd,
    cutIn: c.cutIn,
    cutOut: c.cutOut,
    segments: [{ s: c.cutIn, e: c.cutOut }],
    autoCut: origin === 'auto',
    signalScore: c.score,
    tags: c.tags,
    stage: 'detected',
    stageError: null,
    llm: null,
    approved: false,
    layout: defaultLayout(project.kind),
    camSplit: 40,
    crop: null,
    hookChoice: null,
    hookCustom: '',
    hookOff: false,
    captionStyle: null,
    hookStyle: null,
    zoomEnabled: false,
    zoomAt: null,
    words: null,
    wordsFrom: null,
    wordsTo: null,
    cues: null,
    captions: null,
    watermark: null,
    faces: null,
    previewPath: null,
    previewStart: null,
    previewEnd: null,
    prep: 'none',
    prepMessage: null,
    render: emptyRender(),
    createdAt: new Date().toISOString()
  }
}

/** Campos que mudam o vídeo final: se mudarem depois do render, ele fica desatualizado. */
const RENDER_FIELDS: (keyof ClipPatch)[] = [
  'cutIn',
  'cutOut',
  'segments',
  'layout',
  'camSplit',
  'crop',
  'hookChoice',
  'hookCustom',
  'hookOff',
  'captionStyle',
  'hookStyle',
  'zoomEnabled',
  'zoomAt',
  'cues',
  'watermark'
]

export function saveClip(c: Clip): Clip {
  clipsRepo.save(c)
  emit('clip:updated', c)
  return c
}

export function mutateClip(id: string, fn: (c: Clip) => void): Clip | null {
  const c = clipsRepo.get(id)
  if (!c) return null
  fn(c)
  return saveClip(c)
}

export function markStale(c: Clip): void {
  if (c.render.status === 'done') c.render = { ...c.render, status: 'stale' }
}

export function updateClip(id: string, patch: ClipPatch): Clip {
  const c = clipsRepo.get(id)
  if (!c) throw new Error('Corte não encontrado')
  const duration = projectsRepo.get(c.projectId)?.source?.durationSec ?? Math.max(c.winEnd, c.cutOut)
  const before = JSON.stringify(RENDER_FIELDS.map((k) => c[k as keyof Clip]))
  Object.assign(c, patch)

  // Janela visível na timeline: pode andar pela live inteira, mantendo o tamanho.
  if (patch.winStart !== undefined || patch.winEnd !== undefined) {
    const span = Math.max(10, c.winEnd - c.winStart)
    c.winStart = Math.max(0, Math.min(c.winStart, duration - span))
    c.winEnd = Math.min(duration, c.winStart + span)
  }

  // Trechos em qualquer ponto da live, com duração válida. Só início/fim (corte de um trecho
  // só, ou a IA sugerindo) vira um trecho único.
  if (patch.segments !== undefined || patch.cutIn !== undefined || patch.cutOut !== undefined) {
    c.autoCut = false
    if (patch.segments !== undefined) {
      Object.assign(c, withCuts(normalizeCuts(patch.segments, duration)))
    } else {
      c.cutIn = Math.max(0, Math.min(c.cutIn, duration - MIN_CUT))
      c.cutOut = Math.max(c.cutIn + MIN_CUT, Math.min(c.cutOut, duration, c.cutIn + MAX_CUT))
      c.segments = [{ s: c.cutIn, e: c.cutOut }]
    }
    // a janela acompanha se o corte sair dela (só quando muda início/fim; trechos são
    // postos por você na própria timeline, então a janela fica onde você deixou)
    if (patch.segments === undefined && (c.cutIn < c.winStart || c.cutOut > c.winEnd)) {
      const span = Math.max(c.winEnd - c.winStart, c.cutOut - c.cutIn + 20)
      c.winStart = Math.max(0, Math.min(c.cutIn - 10, duration - span))
      c.winEnd = Math.min(duration, c.winStart + span)
    }
    // legenda acompanha o novo corte sem perder o que já foi editado
    if (c.cues && c.words && !patch.cues) c.cues = mergeCuesInCuts(c.cues, c.words, c.segments, projectSettings(c.projectId).dictionary)
  }
  if (c.zoomAt !== null && cutIndexAt(cutsOf(c), c.zoomAt) < 0) c.zoomAt = null

  const after = JSON.stringify(RENDER_FIELDS.map((k) => c[k as keyof Clip]))
  if (before !== after) markStale(c)
  return saveClip(c)
}

export function rebuildCues(c: Clip): Clip['cues'] {
  if (!c.words) return null
  return applyDictionary(buildCuesInCuts(c.words, cutsOf(c)), projectSettings(c.projectId).dictionary)
}

/** "Clipe 07 · TEXTO DO GANCHO": nos avisos, na confirmação e na lista de agendados. */
export function clipName(c: Clip): string {
  return clipTitle(c, projectSettings(c.projectId).text)
}

export function hookText(c: Clip): string | null {
  return hookTextFor(c, projectSettings(c.projectId).text)
}

/** Momento do zoom: o escolhido, ou o pico detectado se estiver dentro do corte. */
export function zoomMoment(c: Clip): number | null {
  return zoomPoint(c)
}

export function nextClipNumber(projectId: string): number {
  return clipsRepo.byProject(projectId).reduce((m, c) => Math.max(m, c.number), 0) + 1
}

export function createManualClip(projectId: string, at: number): Clip {
  const p = projectsRepo.get(projectId)
  if (!p?.source) throw new Error('Projeto ainda sem análise do arquivo.')
  const half = projectSettings(projectId).windowSec
  const dur = p.source.durationSec
  const t = Math.max(0, Math.min(dur - MIN_CUT, at))
  const out = Math.min(dur, t + MANUAL_CUT_SEC)
  const cand: Candidate = {
    peak: t,
    // folga dos dois lados pra ajustar nas alças
    winStart: Math.max(0, t - half),
    winEnd: Math.min(dur, out + half),
    cutIn: t,
    cutOut: out,
    score: 1,
    tags: ['manual']
  }
  const c = newClip(p, cand, nextClipNumber(projectId), 'manual')
  c.approved = true
  clipsRepo.save(c)
  emit('clips:added', [c])
  return c
}
