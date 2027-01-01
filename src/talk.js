// Pure text helpers for the conversation.

/** Splits finished sentences off the front, so speech can start before the reply is complete. */
export function takeSentences(text) {
  const out = [];
  let m;
  while ((m = /^([\s\S]*?[.!?…।。！？]+["')\]]*)(\s+|(?<=[。！？])(?=\S))/.exec(text))) {
    out.push(m[1].trim());
    text = text.slice(m[0].length);
  }
  return { sentences: out, rest: text };
}

/** What the voice should read: no markdown marks and no emoji, which it would spell out. */
export function speakable(text) {
  return text
    .replace(/[\p{Extended_Pictographic}\u2669-\u266f\ufe0f\u200d]/gu, '')
    .replace(/[*_#`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Her replies begin with a tag, "[heard: the user's words; they feel: tired; face: gentle] reply", and may
 * end with more: "[note: Exam, College | The exam is on Tuesday.] [from: 1, 3] [do: play | Senbonzakura]". None of that is said or
 * shown, not even while it is still open. A tag with "recall" asks for a memory instead
 * of answering, one with "look" for a picture of the screen.
 */
export function splitHeard(text) {
  const t = text.trimStart();
  const end = t.search(/[\]\n]/); // a forgotten bracket ends with the line
  if (t.startsWith('[') && end < 0) return { heard: '', feel: '', face: '', move: '', recall: '', look: false, reply: '', notes: [], from: [], todo: [] };
  const tagged = t.startsWith('[') && /^\[\s*(heard|they feel|face|move|recall|look):/i.test(t);
  const tag = tagged ? t.slice(1, end) : '', rest = tagged ? t.slice(end + 1) : t;
  const field = (name) => new RegExp(`(?:^|;)\\s*${name}:\\s*(.*?)\\s*(?=;\\s*(?:they feel|face|move|recall|look):|$)`, 'i').exec(tag)?.[1] ?? '';
  return {
    heard: field('heard'),
    feel: field('they feel'),
    face: field('face').toLowerCase(),
    move: field('move'),
    recall: field('recall'),
    look: !!field('look'),
    reply: rest.replace(/\s*\[[^\]]*(\]|$)/g, '').trimStart(),
    notes: [...rest.matchAll(/\[note:([^|\]]+)\|([^\]]+)\]/gi)].map(([, topics, fact]) => ({ topics: topics.split(','), fact })),
    todo: [...rest.matchAll(/\[do:\s*([a-z]+)\s*(?:\|([^\]]*))?\]/gi)].map(([, verb, about = '']) => ({ verb: verb.toLowerCase(), about: about.trim() })),
    from: [...rest.matchAll(/\[from:([^\]]+)\]/gi)].flatMap(([, n]) => (n.match(/\d+/g) ?? []).map(Number)),
  };
}

/** 16-bit mono WAV, which Gemini accepts (it does not take the browser's own recording format). */
export function wav(samples, rate) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Uint8Array(v.buffer);
}

/** What was said in a transcript: Whisper writes sounds as "[MUSIC]" or "(sighs)". */
export function spokenWords(text) {
  const said = text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(said) ? said : '';
}

/** Whether the microphone picked up her own voice: nearly every word heard is one she was saying. */
export function isEcho(heard, saying) {
  const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  const hers = new Set(words(saying)), got = words(heard);
  return got.length > 2 && got.filter((w) => hers.has(w)).length / got.length >= 0.8;
}

/**
 * Tells from the loudness, given about every 80 ms, when you start and stop talking.
 * While she speaks (`hers`) it takes a louder sound: some of her voice can leak in.
 * Speech falls to the noise of the room between syllables and music doesn't, so the quietest moment of the last
 * seconds is the noise that you have to be louder than.
 * ponytail: loudness can't tell speech from a slammed door; a speech detector such as Silero can.
 */
export function turnTaker(now) {
  let run = 0, from = now, last = now, since = now, talking = false;
  const recent = [];
  return (level, now, hers) => {
    if (hers) since = now; // your time starts when she is done
    recent.push(level);
    if (recent.length > 30) recent.shift();
    const noise = recent.length < 12 ? 0.01 : Math.min(...recent);
    const loud = level > Math.max(noise * (hers ? 4 : 3), hers ? 0.03 : 0.012);
    if (loud) {
      if (!run && !talking) from = now;
      run += 1;
      last = now;
    } else run = Math.max(0, run - 0.5);
    let event = null;
    if (!talking && run > 2) { talking = true; event = 'start'; }
    else if (talking && (now - last > 1200 || now - from > 30000)) event = 'done';
    else if (!talking && now - since > 12000) event = 'quiet';
    return { event, from };
  };
}
