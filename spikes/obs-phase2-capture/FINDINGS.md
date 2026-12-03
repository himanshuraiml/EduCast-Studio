# Phase 2 capture completeness — findings

Ran on the same machine as Phases 0 and 1: macOS 27.0 (Build 26A428), Apple
M5, arm64, OBS.app 32.2.2. **macOS only** — same Windows gap as before.
Forked from `spikes/obs-vertical-slice`, so everything in its FINDINGS.md
still applies here and isn't repeated.

> **Correction notice.** An earlier version of this file concluded that the
> microphone was silent because this machine had "no live audio reaching the
> input device", and that `coreaudio_output_capture` and `sck_audio_capture`
> were non-functional here. Both conclusions were wrong. The hardware was
> fine and so were those sources. The real cause was one missing call in
> this spike's own code, described below. The earlier workaround that routed
> `screen_capture`'s bundled audio as the system-audio path has been removed.

## Verdict: pass, with all three audio tracks carrying real, isolated signal

| Check | Result |
|---|---|
| Camera composited as picture-in-picture over the screen | **Pass, confirmed visually.** Real device (`macos-avcapture`, selected by UID from enumeration) placed bottom-right at 22% width. A screenshot of the running preview shows a live face in that corner. |
| Mic captured | **Pass.** A probe on the mic source measured a -17.0 dBFS peak; the raw-mic track in the file independently measured -16.9 dB peak. |
| System audio captured | **Pass.** A dedicated `sck_audio_capture` source captured a tone played through the speakers. |
| Three tracks independently routed | **Pass, proven by isolation, not just difference.** See "Verifying isolation" below. |
| Multi-camera switch mechanism | **Pass for the mechanism; not verified across two real devices.** `obs_sceneitem_set_visible` toggled mid-recording with no glitch. Only one physical camera exists here. |
| Device enumeration | **Pass.** `system_profiler SPCameraDataType`/`SPAudioDataType -json` returns the exact identifiers the plugins expect. |
| Timebase still honest with the added sources | **Pass.** `Δ=-1.0ms` against an 8.000s wall-clock window. |

## Bug 1: every source defaults to feeding every mixer bus

Every newly created source defaults to `audio_mixers = 0xFF`
(`libobs/obs-source.c:260`). `screen_capture` captures system audio whether
asked to or not (the Phase 1 finding), so left alone its copy lands on all
three tracks.

This was caught by decoding each track and hashing the PCM
(`ffmpeg -map 0:a:N -f md5 -`), which showed all three byte-identical.
`ffprobe` alone reported three healthy, distinct streams and could not see
it.

**Fix:** `obs_source_set_audio_mixers(screen_source, 0)`, and the same for the
camera source. Every source's mixer bitmask must be set explicitly.

## Bug 2: an audio source that is not on an output channel is never mixed

This is the bug behind the silent microphone, and it was mine.

**Symptom.** The mic device opened and started successfully
(`coreaudio: Device 'MacBook Pro Microphone' [48000 Hz] initialized`, which
`mac-audio.c:683-686` only logs after `AudioOutputUnitStart` succeeds). Every
audio track in the file still read `-91.0 dB`, true digital silence.

**How it was isolated, in order.**

1. Recording the same microphone with an unrelated tool
   (`ffmpeg -f avfoundation -i ":0"`) measured `-31.2 dB` mean, `-12.8 dB`
   peak. The hardware works and this is a real room. The "remote machine"
   theory was dead.
2. `coreaudio_input_capture` is registered with `OBS_SOURCE_AUDIO`
   (`mac-audio.c:1037`), so `obs_source_init_finalize` adds it to libobs's
   global audio source list at creation. Routing into the render list was
   not the problem.
3. A probe attached with `obs_source_add_audio_capture_callback` measured the
   raw samples arriving at the mic source: **867 callbacks, -17.0 dBFS
   peak.** Real audio was reaching the source. It was being lost after that.

**Cause.** In `audio_callback` (`libobs/obs-audio.c`), every audio source is
*rendered*, but the *mix* step only iterates `audio->root_nodes`, and
`root_nodes` is filled exclusively from output channels set with
`obs_set_output_source`. A source that is neither in the scene nor on a
channel is captured, rendered, and then discarded.

`screen_capture`'s audio was heard only because it sits inside the scene on
channel 0. The mic, `coreaudio_output_capture`, and a standalone
`sck_audio_capture` were all loose sources, so all of them were discarded.
That single omission explains every "silent source" observed in this phase.

**Fix.** Assign each audio source to its own output channel, following OBS's
own convention (0 = scene, 1–2 = desktop audio, 3–5 = mic/aux):

```rust
obs_set_output_source(1, sys_source); // sck_audio_capture
obs_set_output_source(3, mic_source); // coreaudio_input_capture
```

## Verifying isolation

A tone was played through the speakers partway through an 8-second
recording, with the microphone picking up the room.

Whole recording:

| Track | Mean | Peak | MD5 (decoded PCM) |
|---|---|---|---|
| Mix | -34.8 dB | -11.8 dB | `66220d8e…` |
| Raw mic | -40.5 dB | -16.9 dB | `dc8e4811…` |
| Raw system | -35.3 dB | -14.0 dB | `64d72cf0…` |

First 1.5 seconds, before the tone:

| Track | Mean | Peak |
|---|---|---|
| Mix | -50.6 dB | -35.5 dB |
| Raw mic | -50.6 dB | -35.5 dB |
| Raw system | -91.0 dB | -91.0 dB |

The second table is the proof. Before the tone, system audio is true silence,
the mic carries room ambience, and the mix equals the mic exactly because it
is mic plus nothing. Over the whole recording all three hashes differ, and
the mix peaks higher than either source alone, as a sum should.

## What didn't get resolved

**True multi-camera A/B switching** between two distinct physical devices is
unverified for lack of a second camera. The visibility-toggle mechanism is
proven; swapping the device behind a camera source live is not.

**Camera audio's `enable_audio: false` effect** was not isolated on its own,
since `obs_source_set_audio_mixers(camera_source, 0)` was applied alongside it.

## What this does *not* answer

**Windows** is untested. **Performance under load** was not measured: no
dropped-frame counter or CPU figure was captured with three sources and three
audio encoders running.
