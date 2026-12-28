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
    try: 'compose FILE_OR_STDIN with independent picture and voice tracks',
    skill: 'editor',
  },
  {
    when: 'A reaction changes the meaning',
    try: 'Hold the face or use zoomBeats',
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
    try: 'spot ID INDEX, lower music or leave a pause',
    skill: 'sound-designer',
  },
  {
    when: 'An answer arrives before its question makes sense',
    try: 'Restore the premise or reorder segments, then check story ID INDEX',
    skill: 'storyteller',
  },
] as const

export function creativeOptions(runtime: { tracker: boolean; motion: boolean } | null) {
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
    'frames ID INDEX',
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
