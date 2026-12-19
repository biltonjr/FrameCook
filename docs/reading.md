# Whole-transcript reading

The unit of coverage is one supplied cue, including every quiet exchange, repetition and section without candidates. Each block owns up to 100 consecutive cues or 10,000 text units (UTF-16), whichever fills first. Cues stay whole. Two neighboring cues on either side provide context where available. Only indices from `first` through `last` inclusive count towards the block. All times are integer source microseconds.

`percent` is the fraction of cues with recorded reviews, rounded down to two decimal places. Empty transcripts have no percentage. `cueUs` measures the duration of the supplied cues and `uncaptionedUs` the remainder of the recording. Even 100% textual coverage can leave uncaptioned action or missing speech. Verify the original separately.

## Local memory

Reviews live in the library SQLite database, keyed by project and block. They survive restarts and stay out of project revisions, renders and exports. Protect backups like the original transcript. Each block has one replaceable note. A fingerprint binds it to the source ID, duration, exact cue track and block boundaries. A changed track invalidates prior coverage. Replacing a note invalidates the synthesis until the current notes are reconciled again. A project rename or cut adjustment alone preserves the reading. This is working memory for one source. There is no cross-project training or performance feedback.
