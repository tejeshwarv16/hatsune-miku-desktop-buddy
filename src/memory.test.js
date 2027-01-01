import assert from 'node:assert/strict';
import test from 'node:test';
import { brief, cite, entries, parse, recalled, search, topicName } from './memory.js';

/** Files as they would be on disk after these exchanges. */
function disk(...exchanges) {
  const files = new Map();
  for (const [at, x] of exchanges) for (const { file, head, text } of entries(new Date(at), { feel: '', said: 'Ok!', notes: [], ...x })) files.set(file, (files.get(file) ?? head) + text);
  return [...files];
}
const files = disk(
  ['2026-12-30T18:05:09', { text: 'I had biryani\nfor lunch', feel: 'happy', said: 'Rude! None for me?' }],
  ['2027-01-01T23:45:12', { text: 'My maths exam is on Tuesday', notes: [{ topics: ['exam', 'College!'], fact: 'Their maths exam is on 5 January 2027.' }] }],
  ['2027-01-02T09:00:00', { text: 'Good morning' }],
);

test('a chat becomes linked files and comes back from them', () => {
  assert.deepEqual(files.map(([f]) => f), ['chats/2026-12-30.md', 'chats/2027-01-01.md', 'topics/Exam.md', 'chats/2027-01-02.md']);
  assert.match(files[2][1], /- Their maths exam is on 5 January 2027\. Also \[\[College\]\]\. From \[\[2027-01-01#23\.45\.12\]\]/);
  const all = parse(files);
  assert.equal(all.length, 4);
  assert.deepEqual(all[0], { id: '2026-12-30 18.05.09', when: '30 December 2026, 18:05', you: 'I had biryani for lunch', miku: 'Rude! None for me?' });
  assert.equal(all.find((m) => m.fact).fact, 'Their maths exam is on 5 January 2027. Also College.');
  assert.equal(parse([['topics/Cat.md', '- She is called Momo']])[0].fact, 'She is called Momo'); // written by hand
});
test('looking something up finds it, with its date', () => {
  const found = search(parse(files), 'exams maths');
  assert.equal(found.length, 1); // the fact and its moment are one memory
  assert.match(cite(found[0]), /1 January 2027, 23:45/);
  assert.match(recalled(found, 'exam', new Date('2027-01-02T10:00:00')), /Saturday 2 January 2027, 10:00[\s\S]*1\. 1 January 2027, 23:45/);
  assert.match(cite(search(parse(files), 'biryani')[0]), /I had biryani for lunch/);
  assert.deepEqual(search(parse(files), 'dragons'), []);
  assert.match(recalled([], 'dragons', new Date()), /make nothing up/);
});
test('her own recollections are saved, but are no source', () => {
  const more = disk(['2027-01-03T09:00:00', { text: 'What did I eat?', said: 'Biryani!', looked: true }]);
  assert.match(more[0][1], /- Miku \(from memory\): Biryani!/);
  assert.deepEqual(parse(more), []);
});
test('a chat starts with her notes', () => {
  assert.match(brief(parse(files), new Date('2027-01-02T10:00:00')), /last talked on 2 January 2027, 09:00\.[\s\S]*Exam: Their maths exam/);
  assert.match(brief([], new Date()), /empty/);
});
test('topics are safe file names', () => {
  assert.equal(topicName('exam!'), 'Exam');
  assert.equal(topicName('../../etc/passwd'), 'Etc passwd');
  assert.equal(topicName('CON'), 'CON topic');
  assert.equal(topicName('हिन्दी गाने'), 'हिन्दी गाने');
  assert.equal(topicName('***'), '');
});
