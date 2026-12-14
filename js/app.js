import { detectPerson, findPerson, tidyName } from "./parse.js";
import {
  addNote, addPerson, deletePerson, makeBackup, needsBackupReminder, notesFor,
  readBackup, sortedPeople, lastNoteAt, timeAgo,
} from "./data.js";
import { loadState, saveState, requestPersistence } from "./store.js";

const app = document.getElementById("app");
const toastEl = document.getElementById("toast");
let state;

// ---------- helpers ----------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const fullDate = (t) =>
  new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const personById = (id) => state.people.find((p) => p.id === id);

async function persist() {
  try {
    await saveState(state);
    return true;
  } catch (err) {
    console.error(err);
    toast("Couldn't save just now. Your phone may be low on storage. Please try again.", { error: true });
    return false;
  }
}

let toastTimer;
function toast(message, { action, onAction, error = false } = {}) {
  clearTimeout(toastTimer);
  toastEl.className = "toast show" + (error ? " error" : "");
  toastEl.innerHTML = `<span>${esc(message)}</span>` + (action ? `<button type="button">${esc(action)}</button>` : "");
  if (action) {
    toastEl.querySelector("button").onclick = () => {
      hideToast();
      onAction();
    };
  }
  toastTimer = setTimeout(hideToast, error ? 8000 : 5000);
}
function hideToast() {
  toastEl.className = "toast";
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

/** Grows a textarea to fit its text so long notes stay readable. */
function autoGrow(el) {
  const fit = () => {
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  };
  el.addEventListener("input", fit);
  fit();
}

// ---------- views ----------

function render() {
  const route = location.hash.replace(/^#/, "") || "/";
  const personMatch = route.match(/^\/p\/(.+)$/);
  window.scrollTo(0, 0);
  if (personMatch) return renderPerson(decodeURIComponent(personMatch[1]));
  if (route === "/backup") return renderBackup();
  return renderHome();
}

function renderHome() {
  const showReminder = needsBackupReminder(state);
  app.innerHTML = `
    <header class="top">
      <h1>People Notes</h1>
      <a class="link-btn" href="#/backup">Backup</a>
    </header>
    ${showReminder ? `
      <div class="banner" role="status">
        <p>${state.lastBackupAt
          ? "It's been a while since your last backup. If your phone is lost, notes since then would be gone."
          : "Your notes are only on this phone. Save a backup so they're safe if you lose it."}</p>
        <a class="btn small" href="#/backup">Back up now</a>
      </div>` : ""}
    <section class="card" aria-labelledby="quick-title">
      <h2 id="quick-title">Quick note</h2>
      <form id="quick-form" novalidate>
        <label for="quick-text" class="sr-only">Quick note</label>
        <textarea id="quick-text" rows="3" placeholder="e.g. Priya – kid starting school, training for a half marathon"></textarea>
        <p class="hint">Start with their name. Tap the microphone on your keyboard to speak instead of typing.</p>
        <div id="who" class="who" aria-live="polite"></div>
        <div id="picker" class="picker" hidden></div>
        <button class="btn primary full" type="submit" id="save-btn" disabled>Save note</button>
      </form>
    </section>
    <section aria-labelledby="people-title">
      <div class="section-head">
        <h2 id="people-title">People</h2>
        <span class="count">${state.people.length || ""}</span>
      </div>
      ${state.people.length ? `
        <label for="search" class="sr-only">Find a person or note</label>
        <input id="search" type="search" placeholder="Find a person or a note" autocomplete="off">
      ` : ""}
      <ul id="people-list" class="people"></ul>
    </section>`;

  setupQuickNote();
  const search = document.getElementById("search");
  const drawList = () => renderPeopleList(search ? search.value : "");
  search?.addEventListener("input", drawList);
  drawList();
}

function renderPeopleList(query) {
  const list = document.getElementById("people-list");
  if (!state.people.length) {
    list.innerHTML = `<li class="empty">
      <p><strong>No one here yet.</strong></p>
      <p>After you meet someone, jot a line above, like "Sam – just moved to Leeds, loves climbing". They'll appear here.</p>
    </li>`;
    return;
  }
  const people = sortedPeople(state, query);
  if (!people.length) {
    list.innerHTML = `<li class="empty"><p>No one matches "${esc(query)}".</p></li>`;
    return;
  }
  list.innerHTML = people
    .map((p) => {
      const latest = notesFor(state, p.id)[0];
      const when = latest ? `Last note ${timeAgo(latest.createdAt)}` : "No notes yet";
      return `<li><a class="person-row" href="#/p/${encodeURIComponent(p.id)}">
        <span class="avatar" aria-hidden="true">${esc(p.name.trim()[0]?.toUpperCase() || "?")}</span>
        <span class="person-text">
          <span class="person-name">${esc(p.name)}</span>
          ${latest ? `<span class="snippet">${esc(latest.text)}</span>` : ""}
          <span class="meta">${when}</span>
        </span>
      </a></li>`;
    })
    .join("");
}

/** Quick note: detect who it's about as they type, and let them change it. */
function setupQuickNote() {
  const form = document.getElementById("quick-form");
  const text = document.getElementById("quick-text");
  const who = document.getElementById("who");
  const picker = document.getElementById("picker");
  const saveBtn = document.getElementById("save-btn");
  autoGrow(text);

  // A manual choice wins over detection: { personId } or { newName }
  let chosen = null;

  const current = () => {
    const raw = text.value.trim();
    if (chosen?.personId) return { person: personById(chosen.personId), newName: null, note: raw };
    if (chosen?.newName) return { person: null, newName: chosen.newName, note: raw };
    return detectPerson(raw, state.people);
  };

  const update = () => {
    const raw = text.value.trim();
    const r = current();
    picker.hidden = true;
    if (!raw) {
      who.innerHTML = "";
    } else if (r.person) {
      who.innerHTML = `<span>For <strong>${esc(r.person.name)}</strong></span> <button type="button" class="link-btn" id="change-who">Change</button>`;
    } else if (r.newName) {
      who.innerHTML = `<span>New person: <strong>${esc(r.newName)}</strong></span> <button type="button" class="link-btn" id="change-who">Change</button>`;
    } else {
      who.innerHTML = `<span class="muted">Who is this about?</span> <button type="button" class="link-btn" id="change-who">Choose person</button>`;
    }
    document.getElementById("change-who")?.addEventListener("click", openPicker);
    saveBtn.disabled = !(raw && r.note);
  };

  function openPicker() {
    const options = [...state.people]
      .sort((a, b) => lastNoteAt(state, b.id) - lastNoteAt(state, a.id) || a.name.localeCompare(b.name))
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
      .join("");
    picker.innerHTML = `
      ${state.people.length ? `
        <label for="pick-existing">Someone already here</label>
        <select id="pick-existing"><option value="">Choose…</option>${options}</select>
        <p class="or">or</p>` : ""}
      <label for="pick-new">Someone new</label>
      <div class="row">
        <input id="pick-new" type="text" autocomplete="off" autocapitalize="words" placeholder="Their name">
        <button type="button" class="btn" id="pick-new-btn">Use</button>
      </div>`;
    picker.hidden = false;
    who.innerHTML = `<span class="muted">Who is this about?</span>`;
    const sel = document.getElementById("pick-existing");
    sel?.addEventListener("change", () => {
      if (!sel.value) return;
      chosen = { personId: sel.value };
      update();
    });
    const newInput = document.getElementById("pick-new");
    const useNew = () => {
      const name = tidyName(newInput.value);
      if (!name) {
        newInput.focus();
        return;
      }
      const existing = findPerson(name, state.people);
      chosen = existing ? { personId: existing.id } : { newName: name };
      update();
    };
    document.getElementById("pick-new-btn").addEventListener("click", useNew);
    newInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        useNew();
      }
    });
    (sel || newInput).focus();
  }

  text.addEventListener("input", update);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = current();
    if (!r.note) return;
    if (!r.person && !r.newName) {
      openPicker();
      return;
    }
    const person = r.person || addPerson(state, r.newName);
    const note = addNote(state, person.id, r.note);
    if (!(await persist())) {
      // Roll back so what's on screen matches what's saved.
      state.notes = state.notes.filter((n) => n.id !== note.id);
      if (!r.person) state.people = state.people.filter((p) => p.id !== person.id);
      return;
    }
    toast(`Saved to ${person.name}`, { action: "View", onAction: () => go(`#/p/${encodeURIComponent(person.id)}`) });
    renderHome();
  });
  update();
}

function renderPerson(id) {
  const person = personById(id);
  if (!person) {
    app.innerHTML = `
      <header class="top"><a class="back" href="#/">‹ People</a></header>
      <div class="card empty"><p>This person isn't in your list any more.</p><a class="btn" href="#/">Back to people</a></div>`;
    return;
  }
  const notes = notesFor(state, id);
  app.innerHTML = `
    <header class="top">
      <a class="back" href="#/">‹ People</a>
    </header>
    <div class="person-head">
      <h1 id="person-name">${esc(person.name)}</h1>
      <button type="button" class="link-btn" id="rename">Rename</button>
    </div>
    <section class="card">
      <form id="add-form" novalidate>
        <label for="add-text">Add a note about ${esc(person.name)}</label>
        <textarea id="add-text" rows="2" placeholder="What did they mention?"></textarea>
        <button class="btn primary full" type="submit" id="add-btn" disabled>Save note</button>
      </form>
    </section>
    <section aria-labelledby="notes-title">
      <div class="section-head">
        <h2 id="notes-title">${notes.length ? "Things to ask about" : "Notes"}</h2>
        <span class="count">${notes.length || ""}</span>
      </div>
      <ul class="notes">
        ${notes.length ? notes.map(noteItem).join("") : `<li class="empty"><p>No notes yet. Add what they told you above.</p></li>`}
      </ul>
    </section>
    <div class="danger-zone">
      <button type="button" class="btn danger-text" id="delete-person">Delete ${esc(person.name)} and all their notes</button>
    </div>`;

  const addText = document.getElementById("add-text");
  const addBtn = document.getElementById("add-btn");
  autoGrow(addText);
  addText.addEventListener("input", () => (addBtn.disabled = !addText.value.trim()));
  document.getElementById("add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = addText.value.trim();
    if (!t) return;
    const note = addNote(state, id, t);
    if (!(await persist())) {
      state.notes = state.notes.filter((n) => n.id !== note.id);
      return;
    }
    toast("Note saved");
    renderPerson(id);
  });

  document.getElementById("rename").addEventListener("click", () => startRename(person));
  document.getElementById("delete-person").addEventListener("click", async () => {
    if (!confirm(`Delete ${person.name} and all ${notes.length} of their notes? This can't be undone.`)) return;
    const before = structuredClone(state);
    deletePerson(state, id);
    if (!(await persist())) {
      state = before;
      return;
    }
    toast(`${person.name} deleted`);
    go("#/");
  });

  app.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => startEdit(b.dataset.edit)));
  app.querySelectorAll("[data-delete]").forEach((b) =>
    b.addEventListener("click", () => removeNote(b.dataset.delete, id)),
  );
}

function noteItem(n) {
  const edited = n.updatedAt && n.updatedAt - n.createdAt > 60000 ? " · edited" : "";
  return `<li class="note" id="note-${esc(n.id)}">
    <p class="note-text">${esc(n.text)}</p>
    <div class="note-foot">
      <span class="meta"><time datetime="${new Date(n.createdAt).toISOString()}" title="${esc(fullDate(n.createdAt))}">${esc(timeAgo(n.createdAt))}</time> · ${esc(fullDate(n.createdAt))}${edited}</span>
      <span class="note-actions">
        <button type="button" class="link-btn" data-edit="${esc(n.id)}" aria-label="Edit note">Edit</button>
        <button type="button" class="link-btn danger-text" data-delete="${esc(n.id)}" aria-label="Delete note">Delete</button>
      </span>
    </div>
  </li>`;
}

function startEdit(noteId) {
  const note = state.notes.find((n) => n.id === noteId);
  const li = document.getElementById(`note-${noteId}`);
  if (!note || !li) return;
  li.innerHTML = `
    <form class="edit-form" novalidate>
      <label for="edit-${esc(noteId)}" class="sr-only">Edit note</label>
      <textarea id="edit-${esc(noteId)}" rows="2">${esc(note.text)}</textarea>
      <div class="row end">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>`;
  const ta = li.querySelector("textarea");
  autoGrow(ta);
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  li.querySelector("[data-cancel]").addEventListener("click", () => renderPerson(note.personId));
  li.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = ta.value.trim();
    if (!t) {
      toast("A note can't be empty. Use Delete to remove it.", { error: true });
      return;
    }
    const old = { text: note.text, updatedAt: note.updatedAt };
    note.text = t;
    note.updatedAt = Date.now();
    if (!(await persist())) {
      Object.assign(note, old);
      return;
    }
    renderPerson(note.personId);
  });
}

async function removeNote(noteId, personId) {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note) return;
  state.notes = state.notes.filter((n) => n.id !== noteId);
  if (!(await persist())) {
    state.notes.push(note);
    return;
  }
  renderPerson(personId);
  toast("Note deleted", {
    action: "Undo",
    onAction: async () => {
      state.notes.push(note);
      await persist();
      if (location.hash === `#/p/${encodeURIComponent(personId)}`) renderPerson(personId);
    },
  });
}

function startRename(person) {
  const head = app.querySelector(".person-head");
  head.innerHTML = `
    <form id="rename-form" class="rename" novalidate>
      <label for="rename-input" class="sr-only">Name</label>
      <input id="rename-input" type="text" value="${esc(person.name)}" autocapitalize="words" autocomplete="off">
      <button type="button" class="btn" data-cancel>Cancel</button>
      <button type="submit" class="btn primary">Save</button>
    </form>`;
  const input = document.getElementById("rename-input");
  input.focus();
  input.select();
  head.querySelector("[data-cancel]").addEventListener("click", () => renderPerson(person.id));
  document.getElementById("rename-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = tidyName(input.value);
    if (!name) {
      toast("Please enter a name.", { error: true });
      return;
    }
    const clash = state.people.find((p) => p.id !== person.id && p.name.toLowerCase() === name.toLowerCase());
    if (clash) {
      toast(`You already have someone called ${clash.name}. Try adding a surname.`, { error: true });
      return;
    }
    const old = person.name;
    person.name = name;
    if (!(await persist())) {
      person.name = old;
      return;
    }
    renderPerson(person.id);
  });
}

function renderBackup() {
  const last = state.lastBackupAt
    ? `Last backup: ${timeAgo(state.lastBackupAt)} (${fullDate(state.lastBackupAt)}).`
    : "You haven't made a backup yet.";
  app.innerHTML = `
    <header class="top"><a class="back" href="#/">‹ People</a></header>
    <h1>Backup &amp; restore</h1>
    <section class="card">
      <h2>Save a backup</h2>
      <p>Your notes live only on this phone. A backup is a small file you can keep in Files, iCloud Drive or email to yourself, so nothing is lost if you change or lose your phone.</p>
      <p class="meta">${esc(last)}</p>
      <button type="button" class="btn primary full" id="export">Save a backup</button>
    </section>
    <section class="card">
      <h2>Restore from a backup</h2>
      <p>Use this on a new phone. It replaces everything currently in the app with what's in the backup.</p>
      <label for="import-file" class="btn full file-btn">Choose backup file</label>
      <input id="import-file" type="file" accept=".json,application/json" class="sr-only">
    </section>`;

  document.getElementById("export").addEventListener("click", exportBackup);
  document.getElementById("import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const result = readBackup(await file.text());
    if (!result.ok) {
      toast(result.error, { error: true });
      return;
    }
    const n = result.state.people.length;
    const m = result.state.notes.length;
    if (!confirm(`Replace everything in the app with this backup (${n} people, ${m} notes)?`)) return;
    const before = state;
    state = result.state;
    if (!(await persist())) {
      state = before;
      return;
    }
    toast(`Restored ${n} people and ${m} notes`);
    go("#/");
  });
}

async function exportBackup() {
  const now = Date.now();
  const json = JSON.stringify(makeBackup(state, now), null, 2);
  const name = `people-notes-backup-${new Date(now).toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: "application/json" });
  let saved = false;
  try {
    // On iPhone this opens the share sheet, where "Save to Files" keeps it safe.
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "People Notes backup" });
      saved = true;
    }
  } catch (err) {
    if (err.name === "AbortError") return; // They closed the share sheet.
  }
  if (!saved) {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  state.lastBackupAt = now;
  await persist();
  toast("Backup saved");
  renderBackup();
}

// ---------- start ----------

async function start() {
  try {
    state = await loadState();
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="card empty">
      <p><strong>Couldn't open your notes.</strong></p>
      <p>If you're in a Private browsing tab, open the app from your home screen or a normal tab instead. Otherwise, close the app fully and open it again.</p>
    </div>`;
    return;
  }
  requestPersistence();
  window.addEventListener("hashchange", render);
  render();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("Offline mode unavailable", err));
  }
}

start();
