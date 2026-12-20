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

export const capabilities = {
  timebase: 'microseconds',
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
    customMotionRender:
      'motion-render ENTRY_JSX [--width=W] [--height=H] [--duration=S] [--name=NAME] [--props=JSON]',
    motionAssetLimit,
  },
  inserts: { insertModes, insertLimit, maxInserts, import: 'cutaway FILE' },
  audio: {
    sourceAudio: { maxRanges: maxAudioClips, minDuration: minAudioClipDuration, anchor: 'output' },
    hookSounds,
    hookSoundTimings,
    wordSoundModes,
    voicePresets,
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
    'review ID INDEX [PLAN]',
    'preview ID INDEX [PLAN]',
    'preview-frames ID INDEX [PLAN]',
  ],
  measurement: {
    outcomes: 'outcomes ID [PLAN]',
    insights: 'insights [--niche=N] [--platform=P] [--creator=C] [--campaign=K] [--variable=V]',
    niches: outcomeNiches,
    platforms: outcomePlatforms,
    testedVariables: outcomeTestedVariables,
  },
}
