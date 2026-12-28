import { maxGainPoints } from './gain.ts'
import { captionPresets, spokenCaptions } from './caption-presets.ts'
import { audioAnchors, maxAudioClips, minAudioClipDuration } from './audio.ts'
import {
  captionFonts,
  captionScaleRange,
  captionThemes,
  calloutPositions,
  calloutStyles,
  maxCallouts,
} from './callouts.ts'
import { insertModes, insertLimit, maxInserts } from './cutaways.ts'
import { captionMotions } from './emphasis.ts'
import { designs } from './graphics.ts'
import { hookStyles, hookMotions } from './hooks.ts'
import {
  counterEasings,
  layerAnchors,
  layerKinds,
  layerMotions,
  maskModes,
  maxLayers,
  pointerDirections,
} from './layers.ts'
import { layouts, platforms } from './layout.ts'
import { panelHeight, panelWidth } from './panels.ts'
import { maxTakes, minTakeUs, minMontageUs, maxMontageUs } from './montage.ts'
import { motionAssetLimit } from './motion-assets.ts'
import { starters, visualFields } from './looks.ts'
import { outcomeNiches, outcomePlatforms, outcomeTestedVariables } from './outcomes.ts'
import {
  joinSounds,
  joinTransitions,
  maxSegments,
  maxSpeed,
  minClipDuration,
  minSegment,
  minSpeed,
} from './segments.ts'
import { hookSounds, hookSoundTimings, voicePresets, wordSoundModes } from './sound.ts'
import { zoomModes, maxBeats } from './zoom.ts'

// Optional dependencies are checked against the running Studio, never inferred from the brief.
const opportunities = [
  {
    when: 'Dialogue must continue across shots or videos',
    try: 'compose with independent picture and voice, pan or change shot speed',
    skill: 'editor',
  },
  {
    when: 'A variant needs a different length',
    try: 'compose with from.retime by shots or scale',
    skill: 'editor',
  },
  {
    when: 'A reaction changes the meaning',
    try: 'Hold the face, split the frame or use zoomBeats',
    skill: 'director',
  },
  {
    when: 'A small detail is easy to miss',
    try: 'Pointer or spotlight mask until recognition',
    skill: 'director',
  },
  {
    when: 'A moving prop leaves the crop',
    try: 'track ID INDEX X Y W H. Verify before using framing or a native layer path',
    skill: 'director',
    requires: 'tracker',
  },
  {
    when: 'Scale is hard to picture',
    try: 'Counter with a verified value and unit',
    skill: 'director',
  },
  {
    when: 'A route or process needs animation',
    try: 'motion-render for a transparent map or diagram with optional tracking keyframes',
    skill: 'motion',
    requires: 'motion',
  },
  {
    when: 'Names or timed text recur',
    try: 'HyperFrames motion-render @lower-third or @captions with --props',
    skill: 'motion',
    requires: 'motion',
  },
  {
    when: 'The speaker describes something unseen',
    try: 'cutaway FILE for an authorized insert or card',
    skill: 'director',
  },
  {
    when: 'One word reverses the claim',
    try: 'keywords and keywordColor on its spoken onset',
    skill: 'captioner',
  },
  {
    when: 'A revealing sound is buried',
    try: 'spot ID INDEX, duck music during speech or use gainCurve on music or audioClips',
    skill: 'sound-designer',
  },
  {
    when: 'A cut needs an accent',
    try: 'Audition soundbank or a join sound against silence',
    skill: 'sound-designer',
  },
  {
    when: 'The opening gives away the answer',
    try: 'hook-lab for alternate openings, titles and lead-ins',
    skill: 'hook',
  },
  {
    when: 'The style obscures a line',
    try: 'Compare style drafts or caption presets with preview-frames --compact',
    skill: 'captioner',
  },
  {
    when: 'An answer arrives before its question makes sense',
    try: 'Restore the premise or reorder segments, then check story ID INDEX',
    skill: 'storyteller',
  },
] as const

type Runtime = { tracker: boolean; motion: boolean } | null

export function creativeOptions(runtime: Runtime) {
  return opportunities.map((item) =>
    'requires' in item ? { ...item, ready: runtime?.[item.requires] ?? null } : item,
  )
}

export const capabilities = {
  creative: 'capabilities creative',
  timebase: 'microseconds',
  status: 'status [--compact]',
  edit: 'edit ID FILE_OR_STDIN [--compact]',
  montage: {
    command: 'compose FILE_OR_STDIN [--compact]',
    tracks: ['picture', 'voice'],
    variant: { from: ['project', 'version'], retime: ['scale', 'shots'] },
    picture: { speed: [minSpeed, maxSpeed], focus: ['x', 'y', 'endX', 'endY'] },
    maxTakes,
    minTakeUs,
    minMontageUs,
    maxMontageUs,
    cache: 'cache [--limit-mb=N]',
  },
  cuts: {
    maxSegments,
    minSegment,
    minClipDuration,
    speedRange: [minSpeed, maxSpeed],
    joinTransitions,
    joinSounds,
  },
  framing: {
    layouts,
    zoomModes,
    maxBeats,
    splitZoomTarget: 'upper',
    splitPhotoPanel: [panelWidth, panelHeight],
    panels: 'panel [FILE [NAME]]',
    platforms,
  },
  titles: {
    hookStyles,
    hookMotions,
    templates: designs,
    animatedBadge: true,
    placement: 'opening',
  },
  captions: {
    youtube: 'youtube-captions VIDEO_ID LANGUAGE [--auto]',
    styles: visualFields.style.options,
    spokenCaptions,
    captionPresets,
    captionFonts,
    captionThemes,
    captionMotions,
    captionScaleRange,
  },
  callouts: { calloutPositions, calloutStyles, maxCallouts },
  layers: {
    kinds: layerKinds,
    anchors: layerAnchors,
    motions: layerMotions,
    maskModes,
    pointerDirections,
    counterEasings,
    maxLayers,
    motionAssets: 'motion-asset [FILE [NAME]]',
    templates: {
      '@captions': 'props: { cues: [{ start, end, text, emphasis? }], accent? }',
      '@lower-third': 'props: { title, subtitle?, accent? }',
    },
    editableSource: 'motion-source SCENE DIR',
    customMotionRender:
      'motion-render DIR_OR_HTML_OR_TEMPLATE [--attach=ID:VERSION:INDEX:LAYER] [--at=S] [--width=W] [--height=H] [--duration=S] [--name=NAME] [--props=JSON]',
    motionAssetLimit,
  },
  inserts: { insertModes, insertLimit, maxInserts, import: 'cutaway FILE' },
  audio: {
    sourceAudio: { maxRanges: maxAudioClips, minDuration: minAudioClipDuration, anchor: 'output' },
    hookSounds,
    hookSoundTimings,
    wordSoundModes,
    voicePresets,
    gainCurve: {
      targets: ['music', 'audioClips'],
      maxGainPoints,
      point: '{ at: local microseconds, db: -60..0 }',
    },
    music: 'music [FILE]',
    customAudio: 'sound [FILE]',
    audioAnchors,
    maxAudioClips,
  },
  styles: starters.map((s) => s.name),
  inspection: [
    'listen ID --range=START_US:END_US',
    'listen ID INDEX [PLAN]',
    'listen JOB_ID',
    'reading ID [next|BLOCK|notes [FROM]]',
    'scout ID [LIMIT [FOCUS]] [--multimodal] [--range=START_US:END_US]',
    'style ID INDEX NAME [PLAN] [--full|--captions]',
    'story ID INDEX [PLAN]',
    'spot ID INDEX [PLAN]',
    'scene ID START_US END_US [COUNT]',
    'frames ID INDEX [COUNT]',
    'analyze ID INDEX',
    'track ID INDEX X Y W H',
    'ocr ID INDEX [COUNT]',
    'speakers ID INDEX [--with-vision]',
    'review ID INDEX [PLAN] [--compact]',
    'preview ID INDEX [PLAN] [--compact]',
    'preview-frames ID INDEX [PLAN] [--compact]',
  ],
  measurement: {
    outcomes: 'outcomes ID [PLAN]',
    insights: 'insights [--niche=N] [--platform=P] [--creator=C] [--campaign=K] [--variable=V]',
    niches: outcomeNiches,
    platforms: outcomePlatforms,
    testedVariables: outcomeTestedVariables,
  },
}

// Group help and targeted lookups together so additions remain discoverable.
const byTopic = {
  session: [
    'capabilities [creative|TOPIC]',
    'projects',
    'handoff ID [note N|save PLAN]',
    'profiles',
    'import FILE',
    'get ID [VERSION]',
    'context ID [FIRST_CUE [COUNT]]',
    'brief ID INDEX',
    capabilities.status,
    'proxy ID',
    'resume [ID]',
    'jobs',
  ],
  inspection: [...capabilities.inspection, 'reading ID save|synthesize FILE_OR_STDIN_DASH'],
  cuts: [
    'direct ID FILE_OR_STDIN_DASH',
    'produce ID FILE_OR_STDIN_DASH',
    'tighten ID INDEX [MIN_PAUSE_MS]',
    'lead ID VERSION INDEX FIRST_US LAST_US',
    capabilities.edit,
  ],
  montage: [capabilities.montage.command, capabilities.montage.cache],
  framing: [capabilities.framing.panels, 'overlay PNG'],
  titles: ['hook-lab ID FILE_OR_STDIN_DASH'],
  captions: [
    capabilities.captions.youtube,
    'captions ID FILE [OFFSET_SECONDS]',
    'audio ID',
    'stitch ID DIRECTORY',
    'align ID INDEX',
  ],
  callouts: [],
  layers: [],
  motion: [
    capabilities.layers.motionAssets,
    capabilities.layers.customMotionRender,
    capabilities.layers.editableSource,
  ],
  inserts: [capabilities.inserts.import],
  audio: [
    'music [FILE [neutral|calm|focus|energy]]',
    capabilities.audio.customAudio,
    'soundbank [QUERY] | soundbank PRESET FILE.wav [SECONDS]',
  ],
  styles: [],
  delivery: [
    'post ID INDEX [tiktok|reels|shorts]',
    'render ID VERSION INDEX',
    'audit JOB_ID',
    'safe-sheet JOB_ID [tiktok|reels|shorts]',
    'batch ID',
    'batch ID VERSION INDEX,INDEX',
    'deliver ID',
    'deliver ID VERSION INDEX,INDEX',
  ],
  measurement: [capabilities.measurement.outcomes, capabilities.measurement.insights],
}
export const commands = Object.values(byTopic).flat()

export function capabilityReport(topic: string | undefined, runtime: Runtime) {
  if (topic === undefined) return { ...capabilities, runtime }
  if (topic === 'creative')
    return { topics: Object.keys(byTopic), options: creativeOptions(runtime) }
  if (topic === 'analysis') topic = 'inspection'
  if (!Object.hasOwn(byTopic, topic)) throw Error('INVALID_ARGUMENT')
  const key = topic as keyof typeof byTopic
  const base = { timebase: capabilities.timebase, runtime }
  if (key === 'session' || key === 'delivery') return { ...base, commands: byTopic[key] }
  if (key === 'motion') {
    const { templates, motionAssetLimit, maxLayers, anchors } = capabilities.layers
    return {
      ...base,
      motion: { templates, motionAssetLimit, maxLayers, anchors },
      commands: byTopic.motion,
    }
  }
  if (key === 'inspection') return { ...base, inspection: byTopic.inspection }
  // These sections already include all their command signatures.
  if (key === 'measurement' || key === 'montage' || key === 'inserts')
    return { ...base, [key]: capabilities[key] }
  return {
    ...base,
    [key]: capabilities[key],
    ...(byTopic[key].length ? { commands: byTopic[key] } : {}),
  }
}
