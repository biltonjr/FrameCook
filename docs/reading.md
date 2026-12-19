# Whole-transcript reading

The unit of coverage is one supplied cue, including every quiet exchange, repetition and section without candidates. Each block owns up to 100 consecutive cues or 10,000 text units (UTF-16), whichever fills first. Cues stay whole. Two neighboring cues on either side provide context where available. Only indices from `first` through `last` inclusive count towards the block. All times are integer source microseconds.

`percent` is the fraction of cues with recorded reviews, rounded down to two decimal places. Empty transcripts have no percentage. `cueUs` measures the duration of the supplied cues and `uncaptionedUs` the remainder of the recording. Even 100% textual coverage can leave uncaptioned action or missing speech. Verify the original separately.
