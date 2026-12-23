import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeLocalMood, resolveStableMoodLevel } from '../src/frontend/src/features/music/localMoodAnalyzer.js';
import { createMusicPlayer } from '../src/frontend/src/features/music/musicPlayer.js';
import { LUMI_POSES, resolveLumiPose, resolvePageWhisper } from '../src/frontend/src/components/lumi/lumiPoses.js';

class FakeAudio {
  constructor() {
    this.src = '';
    this.loop = false;
    this.preload = 'auto';
    this.volume = 1;
    this.currentTime = 0;
    this.paused = true;
    this.playCalls = 0;
    this.pauseCalls = 0;
  }
  play() {
    this.playCalls += 1;
    if (FakeAudio.rejectPlayWith) {
      return Promise.reject(FakeAudio.rejectPlayWith);
    }
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }
}
FakeAudio.rejectPlayWith = null;

test('local mood analyzer classifies Vietnamese and English sadness/happiness accurately', () => {
  const verySad = analyzeLocalMood('Hôm nay tôi rất buồn, đau lòng và kiệt sức muốn khóc cả ngày.');
  assert.ok(verySad.level <= 2, `expected sad level <= 2, got ${verySad.level} (score=${verySad.score})`);

  const calm = analyzeLocalMood('Today I went to the store, bought milk, and stayed home quietly.');
  assert.equal(calm.level, 3);

  const veryHappy = analyzeLocalMood('I am so happy and excited today, everything was amazing and wonderful!');
  assert.ok(veryHappy.level >= 4, `expected happy level >= 4, got ${veryHappy.level} (score=${veryHappy.score})`);

  // Short 4-5 word emotional test sentences work with minWords: 3 and have confidence > 0
  const shortSadVi = analyzeLocalMood('Hôm nay tôi rất buồn', { minWords: 3 });
  assert.ok(shortSadVi.level <= 2 && shortSadVi.confidence > 0, `got ${JSON.stringify(shortSadVi)}`);
  const shortHappyEn = analyzeLocalMood('I feel so happy', { minWords: 3 });
  assert.ok(shortHappyEn.level >= 4 && shortHappyEn.confidence > 0, `got ${JSON.stringify(shortHappyEn)}`);
  const shortNeutral = analyzeLocalMood('Hôm nay đi chợ', { minWords: 3 });
  assert.equal(shortNeutral.confidence, 0);
});

test('local mood analyzer handles negation and hysteresis properly', () => {
  const negatedSad = analyzeLocalMood('I am not sad anymore, today feels peaceful.');
  assert.ok(negatedSad.level >= 3, `expected negated sad >= 3, got ${negatedSad.level} (score=${negatedSad.score})`);

  const negatedSadVi = analyzeLocalMood('Hôm nay mình không buồn nữa, thấy nhẹ nhõm hơn.');
  assert.ok(negatedSadVi.level >= 3, `expected negated sad vi >= 3, got ${negatedSadVi.level} (score=${negatedSadVi.score})`);

  // Hysteresis prevents bouncing across 0.75 boundary between 3 and 4
  assert.equal(resolveStableMoodLevel(3, 0.85, { hysteresis: 0.25 }), 3);
  assert.equal(resolveStableMoodLevel(3, 1.15, { hysteresis: 0.25 }), 4);
  assert.equal(resolveStableMoodLevel(4, 0.65, { hysteresis: 0.25 }), 4);
  assert.equal(resolveStableMoodLevel(4, 0.35, { hysteresis: 0.25 }), 3);
});

test('music player handles loop, crossfade switch, autoplay block, suspend, and dispose', async () => {
  FakeAudio.rejectPlayWith = null;
  const created = [];
  class TrackedAudio extends FakeAudio {
    constructor() {
      super();
      created.push(this);
    }
  }
  const player = createMusicPlayer({ AudioCtor: TrackedAudio, initialLevel: 3, crossfadeMs: 0, pauseFadeMs: 0, volume: 0.4 });
  assert.equal(created.length, 2);
  assert.equal(created[0].loop, true);
  assert.equal(created[0].preload, 'none');

  await player.play({ fromUser: false });
  assert.equal(player.getState().playing, true);
  assert.equal(created[0].volume, 0.4);
  assert.match(created[0].src, /mood-3\.mp3$/);

  // Switch track uses second deck and stops first deck
  await player.setTrack(5, { autoPlay: true });
  assert.equal(player.getState().level, 5);
  assert.equal(player.getState().playing, true);
  assert.match(created[1].src, /mood-5\.mp3$/);
  assert.equal(created[0].paused, true);

  // Suspend for microphone recording pauses, unsuspending resumes
  player.setSuspended(true);
  assert.equal(player.getState().suspended, true);
  assert.equal(player.getState().playing, false);
  player.setSuspended(false);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(player.getState().suspended, false);
  assert.equal(player.getState().playing, true);

  // User pause stays paused even after suspend toggles
  player.pause({ fromUser: true });
  assert.equal(player.getState().userPaused, true);
  player.setSuspended(true);
  player.setSuspended(false);
  assert.equal(player.getState().playing, false);

  // Autoplay block handling
  const blockedErr = new Error('Autoplay blocked');
  blockedErr.name = 'NotAllowedError';
  FakeAudio.rejectPlayWith = blockedErr;
  await player.play({ fromUser: true });
  assert.equal(player.getState().autoplayBlocked, true);
  assert.equal(player.getState().playing, false);

  FakeAudio.rejectPlayWith = null;
  await player.unlock();
  assert.equal(player.getState().autoplayBlocked, false);
  assert.equal(player.getState().playing, true);

  player.dispose();
  assert.equal(created[0].paused, true);
  assert.equal(created[1].paused, true);
});

test('Lumi mood poses map 1-5 and always yield to writing, recording, reflecting, and cards', () => {
  for (let level = 1; level <= 5; level += 1) {
    assert.ok(LUMI_POSES[`mood-${level}`], `missing pose mood-${level}`);
    assert.equal(resolveLumiPose({ moodLevel: level, hasEntryToday: true }), `mood-${level}`);
    assert.match(resolvePageWhisper({ moodLevel: level }), /\S+/);
  }

  // User's rule: if Lumi is sad (mood 1) and user writes entry #2, Lumi switches to writing!
  assert.equal(resolveLumiPose({ moodLevel: 1, isWriting: true }), 'writing');
  assert.equal(resolveLumiPose({ moodLevel: 1, isRecording: true }), 'listening');
  assert.equal(resolveLumiPose({ moodLevel: 5, isReflecting: true }), 'thinking');
  assert.equal(resolveLumiPose({ moodLevel: 2, cardOpen: true, mode: 'quote' }), 'quote');
  assert.equal(resolveLumiPose({ moodLevel: 4, mode: 'reminder', hasEntryToday: true }), 'reminder');

  // When mood expires (null), Lumi reverts cleanly to normal poses
  assert.equal(resolveLumiPose({ moodLevel: null, hasEntryToday: true, hour: 14 }), 'reading');
  assert.equal(resolveLumiPose({ moodLevel: null, hasEntryToday: true, hour: 22 }), 'cozy-tea');
  assert.equal(resolveLumiPose({ moodLevel: null, hasEntryToday: false, hour: 14 }), 'sleepy');
});

test('music player survives StrictMode dispose-and-recreate cleanly', async () => {
  FakeAudio.rejectPlayWith = null;
  const first = createMusicPlayer({ AudioCtor: FakeAudio, initialLevel: 3, crossfadeMs: 0, pauseFadeMs: 0 });
  await first.play({ fromUser: false });
  first.dispose();
  assert.equal(first.getState().playing, false);

  const second = createMusicPlayer({ AudioCtor: FakeAudio, initialLevel: 1, crossfadeMs: 0, pauseFadeMs: 0 });
  await second.play({ fromUser: false });
  assert.equal(second.getState().playing, true);
  assert.equal(second.getState().level, 1);
  second.dispose();
});
