import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyState, addPerson, addNote, notesFor, sortedPeople, deletePerson,
  makeBackup, readBackup, needsBackupReminder, timeAgo,
} from "../js/data.js";

const DAY = 86400000;

test("notes come back newest first", () => {
  const s = emptyState();
  const p = addPerson(s, "Priya", 0);
  addNote(s, p.id, "old", 1000);
  addNote(s, p.id, "new", 5000);
  assert.deepEqual(notesFor(s, p.id).map((n) => n.text), ["new", "old"]);
});

test("people sorted by latest note and searchable by note text", () => {
  const s = emptyState();
  const a = addPerson(s, "Ann", 0);
  const b = addPerson(s, "Ben", 0);
  addNote(s, a.id, "likes jazz", 100);
  addNote(s, b.id, "moving to Leeds", 200);
  assert.deepEqual(sortedPeople(s).map((p) => p.name), ["Ben", "Ann"]);
  assert.deepEqual(sortedPeople(s, "jazz").map((p) => p.name), ["Ann"]);
  assert.deepEqual(sortedPeople(s, "be").map((p) => p.name), ["Ben"]);
});

test("deleting a person removes their notes", () => {
  const s = emptyState();
  const a = addPerson(s, "Ann");
  addNote(s, a.id, "x");
  deletePerson(s, a.id);
  assert.equal(s.people.length, 0);
  assert.equal(s.notes.length, 0);
});

test("backup round trip", () => {
  const s = emptyState();
  const a = addPerson(s, "Ann");
  addNote(s, a.id, "likes jazz");
  const r = readBackup(JSON.stringify(makeBackup(s)));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.people, s.people);
  assert.deepEqual(r.state.notes, s.notes);
});

test("bad backup files give a friendly error", () => {
  assert.equal(readBackup("not json").ok, false);
  assert.equal(readBackup('{"hello":1}').ok, false);
  assert.equal(readBackup(JSON.stringify({ format: "people-notes-backup", version: 99, people: [], notes: [] })).ok, false);
  assert.match(readBackup("nope").error, /backup/);
});

test("backup drops broken entries and orphan notes", () => {
  const data = {
    format: "people-notes-backup", version: 1,
    people: [{ id: "a", name: "Ann", createdAt: 1 }, { id: "b" }],
    notes: [
      { id: "n1", personId: "a", text: "ok", createdAt: 2 },
      { id: "n2", personId: "zzz", text: "orphan", createdAt: 2 },
    ],
  };
  const r = readBackup(JSON.stringify(data));
  assert.equal(r.state.people.length, 1);
  assert.equal(r.state.notes.length, 1);
  assert.equal(r.state.notes[0].updatedAt, 2);
});

test("backup reminder", () => {
  const s = emptyState();
  const a = addPerson(s, "Ann", 0);
  assert.equal(needsBackupReminder(s, 100 * DAY), false);
  for (let i = 0; i < 5; i++) addNote(s, a.id, "n" + i, i);
  assert.equal(needsBackupReminder(s, 1), false, "new user not nagged straight away");
  assert.equal(needsBackupReminder(s, 8 * DAY), true, "never backed up after a week");
  s.lastBackupAt = 10;
  assert.equal(needsBackupReminder(s, 30 * DAY), false, "no changes since backup");
  addNote(s, a.id, "later", 20);
  assert.equal(needsBackupReminder(s, 5 * DAY), false, "backup is recent");
  assert.equal(needsBackupReminder(s, 30 * DAY), true);
});

test("timeAgo", () => {
  const now = new Date(2026, 11, 14, 12).getTime();
  assert.equal(timeAgo(now - 1000, now), "today");
  assert.equal(timeAgo(now - DAY, now), "yesterday");
  assert.equal(timeAgo(now - 3 * DAY, now), "3 days ago");
  assert.equal(timeAgo(now - 8 * DAY, now), "last week");
  assert.equal(timeAgo(now - 20 * DAY, now), "2 weeks ago");
  assert.equal(timeAgo(now - 45 * DAY, now), "a month ago");
  assert.equal(timeAgo(now - 200 * DAY, now), "6 months ago");
  assert.equal(timeAgo(now - 800 * DAY, now), "2 years ago");
});
