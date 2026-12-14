// Works out who a quick note is about, from free-form text such as
// "Priya – kid starting school" or "priya training for a half marathon".
// Kept free of browser APIs so it can be unit tested with Node.

const SEPARATOR = /^\s*([^:–—,\n]{1,40}?)(?:\s*[:–—,]\s*|\s+-\s+)([\s\S]+)$/;
const MAX_NAME_WORDS = 4;

export function normalise(s) {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

export function firstName(name) {
  return normalise(name).split(" ")[0];
}

/** Tidy a typed or dictated name: collapse spaces, capitalise each word. */
export function tidyName(name) {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w) => (w ? w[0].toLocaleUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Find an existing person by full name, or by a first name only one person has. */
export function findPerson(name, people) {
  const n = normalise(name);
  if (!n) return null;
  const exact = people.find((p) => normalise(p.name) === n);
  if (exact) return exact;
  if (!n.includes(" ")) {
    const byFirst = people.filter((p) => firstName(p.name) === n);
    if (byFirst.length === 1) return byFirst[0];
  }
  return null;
}

function stripLeadingSeparator(s) {
  return s.replace(/^\s*(?:[:–—,]|-(?=\s))\s*/, "").trim();
}

/**
 * Returns { person, newName, note }:
 * - person: an existing person the note is about, or null
 * - newName: a name for a person not yet in the list, or null
 * - note: the note text with the name removed
 * If neither person nor newName is set, the caller should ask who it's about.
 */
/** Capitalise the first letter, since the name that came before it is removed. */
function capFirst(s) {
  return s ? s[0].toLocaleUpperCase() + s.slice(1) : s;
}

export function detectPerson(text, people) {
  const r = detectRaw(text, people);
  return { ...r, note: capFirst(r.note) };
}

function detectRaw(text, people) {
  const raw = (text || "").trim();
  const none = { person: null, newName: null, note: raw };
  if (!raw) return none;

  // 1. "Name: note", "Name – note", "Name, note", "Name - note"
  const m = raw.match(SEPARATOR);
  if (m) {
    const candidate = m[1].trim();
    const rest = m[2].trim();
    const existing = findPerson(candidate, people);
    if (existing) return { person: existing, newName: null, note: rest };
  }

  // 2. Text starts with a known full name (longest first), e.g. dictated without punctuation.
  const lower = raw.toLowerCase();
  const byLength = [...people].sort((a, b) => b.name.length - a.name.length);
  for (const p of byLength) {
    const n = normalise(p.name);
    if (lower.startsWith(n) && /^(?:$|[\s:–—,.'’-])/.test(lower.slice(n.length))) {
      const after = raw.slice(n.length);
      // "Priya's son started school" reads best kept whole.
      if (/^['’]/.test(after)) return { person: p, newName: null, note: raw };
      const rest = stripLeadingSeparator(after);
      return { person: p, newName: null, note: rest || raw };
    }
  }

  // 3. Text starts with a first name that only one person has.
  const firstWord = lower.match(/^([^\s:–—,.'’]+)/);
  if (firstWord) {
    const matches = people.filter((p) => firstName(p.name) === firstWord[1]);
    if (matches.length === 1) {
      const after = raw.slice(firstWord[1].length);
      if (/^['’]/.test(after)) return { person: matches[0], newName: null, note: raw };
      const rest = stripLeadingSeparator(after);
      return { person: matches[0], newName: null, note: rest || raw };
    }
  }

  // 4. A new person, when the name is clearly marked off with a separator.
  if (m) {
    const candidate = m[1].trim();
    const words = candidate.split(/\s+/);
    if (words.length <= MAX_NAME_WORDS && /\p{L}/u.test(candidate)) {
      return { person: null, newName: tidyName(candidate), note: m[2].trim() };
    }
  }

  return none;
}
