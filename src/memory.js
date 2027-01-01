// Her memory: linked Markdown files, one per day and one per topic. All her brains share it, and
// Obsidian or Basic Memory can open the folder as a graph.
//   chats/2027-01-01.md   ## 23.45.12, what you said, what she said
//   topics/Exam.md        one line per thing worth knowing, linked to related topics and to that moment

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();

const stamp = (d) => ({ day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join('.') });
/** "2027-01-01", "23.45.12" as "1 January 2027, 23:45" */
const spell = (day, time) => {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}, ${time.slice(0, 5).replace('.', ':')}`;
};

/** A topic as a file name: the same one for "exam" and "Exam!". */
export function topicName(s) {
  const name = oneLine(s.replace(/[^\p{L}\p{M}\p{N} '&-]/gu, ' ')).slice(0, 50).trim();
  const safe = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `${name} topic` : name;
  return safe && safe[0].toUpperCase() + safe.slice(1);
}

/** What to append to which file after one exchange. */
export function entries(at, { text, feel, said, notes, looked }) {
  const { day, time } = stamp(at);
  const head = (title, type) => `---\ntitle: ${title}\ntype: ${type}\ntags: [miku]\n---\n`;
  const out = [{
    file: `chats/${day}.md`, head: head(day, 'chat'),
    text: `\n## ${time}\n\n- You${feel ? ` (${oneLine(feel)})` : ''}: ${oneLine(text)}\n- Miku${looked ? ' (from memory)' : ''}: ${oneLine(said)}\n`,
  }];
  for (const { topics, fact } of notes) {
    const [name, ...more] = [...new Set(topics.map(topicName).filter(Boolean))];
    if (!name || !oneLine(fact)) continue;
    const also = more.length ? ` Also ${more.map((t) => `[[${t}]]`).join(', ')}.` : '';
    out.push({ file: `topics/${name}.md`, head: `${head(name, 'topic')}\n`, text: `- ${oneLine(fact)}${also} From [[${day}#${time}]]\n` });
  }
  return out;
}

/**
 * Everything in the files: exchanges and facts, oldest first. Lines added by hand count too. What she said
 * from memory is left out: she would end up quoting herself instead of you.
 */
export function parse(files) {
  const out = [];
  for (const [file, text] of files) {
    const title = file.replace(/^.*\//, '').replace(/\.md$/, '');
    if (file.startsWith('chats/')) {
      for (const [, time, you, miku] of text.matchAll(/^## ([\d.]+)\s+- You(?: \([^)\n]*\))?: (.*)\n- Miku: (.*)$/gm)) out.push({ id: `${title} ${time}`, when: spell(title, time), you, miku });
    } else {
      for (const [, line] of text.replace(/^---\n[\s\S]*?\n---\n/, '').matchAll(/^- (.+)$/gm)) {
        const [, fact, day, time] = /^(.*?)(?: From \[\[(\d{4}-\d\d-\d\d)#([\d.]+)\]\])?$/.exec(line);
        out.push({ id: day ? `${day} ${time}` : '', when: day ? spell(day, time) : '', topic: title, fact: fact.replace(/\[\[|\]\]/g, '') });
      }
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const words = (s) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const same = (a, b) => a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a))); // exam, exams

/**
 * The memories that fit best, oldest first: rare words count for more, and of equals the newer wins.
 * ponytail: matches words, not meanings, over every file each time. An index or embeddings if that gets slow or misses too much.
 */
export function search(memories, query, most = 6) {
  const all = memories.map((m) => new Set(words([m.topic, m.fact, m.you, m.miku].filter(Boolean).join(' '))));
  const scores = all.map(() => 0);
  for (const q of new Set(words(query))) {
    const hits = all.flatMap((set, i) => ([...set].some((w) => same(w, q)) ? [i] : []));
    for (const i of hits) scores[i] += Math.log(1 + all.length / hits.length);
  }
  const best = scores.map((s, i) => [s, i]).filter(([s]) => s > 0).sort(([a, i], [b, j]) => b - a || j - i);
  const top = best[0]?.[0] ?? 0;
  const found = [], seen = new Set();
  for (const [s, i] of best) {
    const m = memories[i];
    if (s < top * 0.35 || found.length === most) break;
    if (m.id && seen.has(m.id)) continue; // a fact and the moment it comes from are one memory
    seen.add(m.id);
    found.push([i, m]);
  }
  return found.sort(([i], [j]) => i - j).map(([, m]) => m);
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const now = (at) => `Now it is ${DAYS[at.getDay()]} ${spell(...Object.values(stamp(at)))}.`;

/** What she knows when a chat starts: the latest notes, as a reminder of what there is to look up. */
export function brief(memories, at) {
  if (!memories.length) return `${now(at)} Your memory is still empty.`;
  const facts = memories.filter((m) => m.fact).slice(-40).map((m) => `- ${m.topic}: ${clip(m.fact, 200)}${m.when && ` (${m.when})`}`);
  const last = memories.filter((m) => m.you).at(-1);
  return [now(at), last && `You last talked on ${last.when}.`, facts.length && `Your notes about the user:\n${facts.join('\n')}`].filter(Boolean).join(' ');
}

/** What her memory answers when she looks something up. */
export function recalled(found, query, at) {
  if (!found.length) return `(${now(at)} Nothing in your memory fits "${query}". Answer what they just said; say you don't remember and make nothing up.)`;
  const lines = found.map((m, i) => `${i + 1}. ${m.when || 'No date'}: ${m.fact ? `you noted under ${m.topic}: ${clip(m.fact, 300)}` : `they said "${clip(m.you, 300)}", you said "${clip(m.miku, 200)}"`}`);
  return `(${now(at)} This is what your memory has on "${query}":\n${lines.join('\n')}\nNow answer what they just said. Use only what fits, say naturally when it was, and close with [from: N] with the numbers you used. If none of it answers them, say you don't remember and make nothing up.)`;
}

/** The moment itself, straight from the file, to show under her answer. */
export const cite = (m) => `📖 ${m.when || m.topic}: “${clip(m.fact ?? m.you, 90)}”`;
