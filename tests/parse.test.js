import { test } from "node:test";
import assert from "node:assert/strict";
import { detectPerson, findPerson, tidyName } from "../js/parse.js";

const people = [
  { id: "1", name: "Priya Shah" },
  { id: "2", name: "Sam" },
  { id: "3", name: "Sam Ortiz" },
  { id: "4", name: "Mary-Jane" },
];

test("separator with a new name creates a new person", () => {
  for (const t of ["Alex – moving to Leeds", "Alex: moving to Leeds", "Alex, moving to Leeds", "Alex - moving to Leeds"]) {
    const r = detectPerson(t, people);
    assert.equal(r.person, null, t);
    assert.equal(r.newName, "Alex", t);
    assert.equal(r.note, "Moving to Leeds", t);
  }
});

test("new names are tidied", () => {
  assert.equal(detectPerson("tom baker: likes jazz", []).newName, "Tom Baker");
});

test("matches existing person by full name, any case", () => {
  const r = detectPerson("priya shah: kid starting school", people);
  assert.equal(r.person.id, "1");
  assert.equal(r.note, "Kid starting school");
});

test("matches unique first name with separator", () => {
  const r = detectPerson("Priya – training for a half marathon", people);
  assert.equal(r.person.id, "1");
  assert.equal(r.note, "Training for a half marathon");
});

test("dictated text with no punctuation matches a known name", () => {
  const r = detectPerson("Priya training for a half marathon", people);
  assert.equal(r.person.id, "1");
  assert.equal(r.note, "Training for a half marathon");
});

test("longest full name wins over a shorter one", () => {
  const r = detectPerson("Sam Ortiz just got engaged", people);
  assert.equal(r.person.id, "3");
  assert.equal(r.note, "Just got engaged");
  const r2 = detectPerson("Sam just got engaged", people);
  assert.equal(r2.person.id, "2");
});

test("hyphenated names are not split", () => {
  const r = detectPerson("Mary-Jane loves sailing", people);
  assert.equal(r.person.id, "4");
  assert.equal(r.note, "Loves sailing");
});

test("possessive keeps the whole sentence", () => {
  const r = detectPerson("Priya's son started school", people);
  assert.equal(r.person.id, "1");
  assert.equal(r.note, "Priya's son started school");
});

test("a name must be a whole word", () => {
  const r = detectPerson("Samantha: new job", people);
  assert.equal(r.person, null);
  assert.equal(r.newName, "Samantha");
});

test("no name found asks who it is about", () => {
  const r = detectPerson("loves sailing and just got a dog", people);
  assert.equal(r.person, null);
  assert.equal(r.newName, null);
  assert.equal(r.note, "Loves sailing and just got a dog");
});

test("long sentence before a comma is not taken as a name", () => {
  const r = detectPerson("we talked about her trip to the coast last summer, she loved it", []);
  assert.equal(r.newName, null);
});

test("empty input", () => {
  assert.deepEqual(detectPerson("   ", people), { person: null, newName: null, note: "" });
});

test("ambiguous first name is not guessed", () => {
  const two = [{ id: "a", name: "Chris Lee" }, { id: "b", name: "Chris Wu" }];
  const r = detectPerson("Chris got a new bike", two);
  assert.equal(r.person, null);
  assert.equal(findPerson("chris", two), null);
  assert.equal(findPerson("chris wu", two).id, "b");
});

test("tidyName", () => {
  assert.equal(tidyName("  ana   de  souza "), "Ana De Souza");
});
