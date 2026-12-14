// Pure data helpers: creating, changing and validating the saved data.
// No browser APIs here, so this can be unit tested with Node.

export const BACKUP_FORMAT = "people-notes-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_REMINDER_DAYS = 14;

export function emptyState() {
  return { people: [], notes: [], lastBackupAt: null };
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function addPerson(state, name, now = Date.now()) {
  const person = { id: newId(), name: name.trim(), createdAt: now };
  state.people.push(person);
  return person;
}

export function addNote(state, personId, text, now = Date.now()) {
  const note = { id: newId(), personId, text: text.trim(), createdAt: now, updatedAt: now };
  state.notes.push(note);
  return note;
}

export function notesFor(state, personId) {
  return state.notes
    .filter((n) => n.personId === personId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function lastNoteAt(state, personId) {
  let latest = 0;
  for (const n of state.notes) if (n.personId === personId && n.createdAt > latest) latest = n.createdAt;
  return latest;
}

/** People ordered by most recent note, then by name. Optional search filter. */
export function sortedPeople(state, query = "") {
  const q = query.trim().toLowerCase();
  const matches = (p) => {
    if (!q) return true;
    if (p.name.toLowerCase().includes(q)) return true;
    return state.notes.some((n) => n.personId === p.id && n.text.toLowerCase().includes(q));
  };
  return state.people
    .filter(matches)
    .map((p) => ({ p, last: lastNoteAt(state, p.id) || p.createdAt }))
    .sort((a, b) => b.last - a.last || a.p.name.localeCompare(b.p.name))
    .map((x) => x.p);
}

export function deletePerson(state, personId) {
  state.people = state.people.filter((p) => p.id !== personId);
  state.notes = state.notes.filter((n) => n.personId !== personId);
}

export function needsBackupReminder(state, now = Date.now()) {
  if (state.notes.length === 0) return false;
  if (!state.lastBackupAt) {
    // Give a new user a week before nagging.
    const firstNote = Math.min(...state.notes.map((n) => n.createdAt));
    return now - firstNote > 7 * 86400000;
  }
  const newestNote = Math.max(...state.notes.map((n) => n.updatedAt || n.createdAt));
  if (newestNote <= state.lastBackupAt) return false;
  return now - state.lastBackupAt > BACKUP_REMINDER_DAYS * 86400000;
}

export function makeBackup(state, now = Date.now()) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    people: state.people,
    notes: state.notes,
  };
}

/**
 * Checks a backup file's contents. Returns { ok: true, state } or { ok: false, error }.
 * The error is written for the person using the app.
 */
export function readBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't a People Notes backup. Pick the file that ends in .json and that you saved from this app." };
  }
  if (!data || data.format !== BACKUP_FORMAT || !Array.isArray(data.people) || !Array.isArray(data.notes)) {
    return { ok: false, error: "That file isn't a People Notes backup. Pick the file that you saved from this app." };
  }
  if (data.version > BACKUP_VERSION) {
    return { ok: false, error: "This backup was made by a newer version of the app. Reload the app and try again." };
  }
  const isStr = (v) => typeof v === "string" && v.length > 0;
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const people = data.people.filter((p) => p && isStr(p.id) && isStr(p.name) && isNum(p.createdAt));
  const ids = new Set(people.map((p) => p.id));
  const notes = data.notes
    .filter((n) => n && isStr(n.id) && ids.has(n.personId) && typeof n.text === "string" && isNum(n.createdAt))
    .map((n) => ({ ...n, updatedAt: isNum(n.updatedAt) ? n.updatedAt : n.createdAt }));
  return { ok: true, state: { people, notes, lastBackupAt: Date.now() } };
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "5 months ago", "over a year ago" */
export function timeAgo(then, now = Date.now()) {
  const startOfDay = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const w = Math.floor(days / 7);
    return w === 1 ? "last week" : `${w} weeks ago`;
  }
  if (days < 365) {
    const m = Math.floor(days / 30);
    return m === 1 ? "a month ago" : `${m} months ago`;
  }
  return days < 730 ? "a year ago" : `${Math.floor(days / 365)} years ago`;
}
