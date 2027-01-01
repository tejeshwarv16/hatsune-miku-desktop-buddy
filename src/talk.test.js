import assert from 'node:assert/strict';
import test from 'node:test';
import { isEcho, speakable, splitHeard, spokenWords, takeSentences, turnTaker, wav } from './talk.js';

test('sentences are spoken as they finish', () => {
  assert.deepEqual(takeSentences('Yay! You did it. What n'), { sentences: ['Yay!', 'You did it.'], rest: 'What n' });
  assert.deepEqual(takeSentences('It is 28.5 degrees'), { sentences: [], rest: 'It is 28.5 degrees' });
  assert.deepEqual(takeSentences('やった！すごい'), { sentences: ['やった！'], rest: 'すごい' });
});
test('the voice gets no emoji or markdown', () => {
  assert.equal(speakable('*Yay* 🎵 ♪ 28 leeks!'), 'Yay 28 leeks!');
  assert.equal(speakable('🎶'), '');
});
test('tags are split off, and hidden while incomplete', () => {
  const some = (text) => Object.fromEntries(Object.entries(splitHeard(text)).filter(([, v]) => v === true || v.length));
  assert.deepEqual(some('[he'), {});
  assert.deepEqual(some('[heard: hello th'), {});
  assert.deepEqual(some('Hi there!'), { reply: 'Hi there!' });
  assert.deepEqual(some('[Heard: hello there]\nHi!'), { heard: 'hello there', reply: 'Hi!' });
  assert.deepEqual(some('[heard: No; not that.; they feel: flat, low; face: Gentle] Oh no.'), { heard: 'No; not that.', feel: 'flat, low', face: 'gentle', reply: 'Oh no.' });
  assert.deepEqual(some('[they feel: bored; face: grin; move: take hands] Come on!'), { feel: 'bored', face: 'grin', move: 'take hands', reply: 'Come on!' });
  assert.deepEqual(some('[they feel: proud; face: happy\nYay!'), { feel: 'proud', face: 'happy', reply: 'Yay!' });
  assert.deepEqual(some('[heard: what did I eat?; they feel: curious; recall: eat lunch food]'), { heard: 'what did I eat?', feel: 'curious', recall: 'eat lunch food' });
});
test('notes and sources at the end are not said, whole or not', () => {
  const r = splitHeard('[they feel: glad; face: happy] Yay! [note: Exam, College | The exam is on 5 January 2027.] [from: 1, 3]');
  assert.equal(r.reply, 'Yay!');
  assert.deepEqual(r.notes, [{ topics: [' Exam', ' College '], fact: ' The exam is on 5 January 2027.' }]);
  assert.deepEqual(r.from, [1, 3]);
  assert.equal(splitHeard('Yay! [note: Ex').reply, 'Yay!');
  assert.deepEqual(splitHeard('[they feel: keen; face: grin] On it! [do: open | Spotify] [do: Play | Tell Your World, livetune] [do: louder]').todo, [{ verb: 'open', about: 'Spotify' }, { verb: 'play', about: 'Tell Your World, livetune' }, { verb: 'louder', about: '' }]);
  assert.equal(splitHeard('[they feel: curious; look: yes]').look, true);
});
test('a WAV has the right header and clips loud samples', () => {
  const b = wav(new Float32Array([0, 1, -2]), 16000);
  const v = new DataView(b.buffer);
  assert.equal(String.fromCharCode(...b.slice(0, 4)), 'RIFF');
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(b.length, 50);
  assert.deepEqual([v.getInt16(46, true), v.getInt16(48, true)], [32767, -32767]);
});
test('sounds in a transcript are not words', () => {
  assert.equal(spokenWords(' [MUSIC] (sighs) '), '');
  assert.equal(spokenWords('(laughs) no way!'), 'no way!');
});
test('her own voice is told from yours', () => {
  const saying = 'You? Cleaned? Hold on, I need to sit down.';
  assert.ok(isEcho('hold on I need to sit', saying));
  assert.ok(!isEcho('hold on, let me talk', saying));
  assert.ok(!isEcho('hold on', saying)); // too short to say
  assert.ok(!isEcho('anything at all', ''));
});
/** Plays [loudness, ms, she is speaking] and returns the events with their times. */
function hear(...parts) {
  const take = turnTaker(0), events = [];
  let now = 0;
  for (const [level, ms, hers = false] of parts) {
    for (const end = now + ms; now < end;) {
      now += 80;
      const { event, from } = take(level, now, hers);
      if (event) events.push([event, now, from]);
      if (event === 'done' || event === 'quiet') return events;
    }
  }
  return events;
}
test('your turn starts with speech and ends with a pause, not with a breath', () => {
  const [start, done] = hear([0.005, 2000], [0.1, 1000], [0.005, 600], [0.1, 800], [0.005, 3000]);
  assert.equal(start[0], 'start');
  assert.ok(start[2] >= 2000 && start[2] <= 2100); // from the first loud moment
  assert.equal(done[0], 'done');
  assert.ok(done[1] > 5500 && done[1] < 5900);
});
test('a click is not speech, and silence is noticed only after she is done', () => {
  const events = hear([0.02, 20000, true], [0.3, 80], [0.005, 20000]);
  assert.equal(events.length, 1);
  assert.equal(events[0][0], 'quiet');
  assert.ok(events[0][1] > 32000 && events[0][1] < 32300);
});
test('you can talk over her, but her own faint echo does not count', () => {
  assert.deepEqual(hear([0.025, 5000, true]), []);
  assert.equal(hear([0.01, 2000, true], [0.15, 250, true], [0.005, 400, true])[0][0], 'start'); // just "wait!"
});
