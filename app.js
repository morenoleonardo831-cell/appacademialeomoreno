const DAYS = ["Segunda-feira", "Terca-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sabado", "Domingo"];
const STORAGE_KEY = "smartplaceacademy_v3";
const LEGACY_KEYS = ["smartplaceacademy_v2", "smartplaceacademy_v1"];
const AUTH_KEY = "smartplaceacademy_auth_v1";
const APP_LOGO_URL = "https://media.discordapp.net/attachments/1244108122147131544/1506371410723864586/image.png?ex=6a0eadf3&is=6a0d5c73&hm=634973d3462e364cc62e4cb6c83620deee06bdc07c51b232b1132369d8cd6303&=&format=webp&quality=lossless&width=761&height=761";
const REST_DEFAULT = 60;

const state = loadState();
const auth = loadAuth();
const ui = { view: "home", selectedDayId: state.days[0]?.id };
const timers = {};
let brasiliaClockInterval = null;
const formState = { mode: "create", dayId: null, workoutId: null, exerciseId: null };

const views = {
  home: document.getElementById("view-home"),
  days: document.getElementById("view-days"),
  workout: document.getElementById("view-workout"),
  history: document.getElementById("view-history"),
  settings: document.getElementById("view-settings")
};

init();

function init() {
  setupNav();
  setupExerciseModal();
  setupAuth();
  setAppLocked(!auth.loggedIn);
  if (auth.loggedIn) render();
  preventDoubleTapZoom();
  registerSW();
}

function defaultState() {
  return {
    generalNotes: "",
    lastTrainedDay: "",
    days: DAYS.map((d) => ({ id: crypto.randomUUID(), dayName: d, workoutDone: false, lastDoneAt: null, workouts: [newWorkout()] })),
    history: {}
  };
}

function loadState() {
  const parsed = safeLoad(STORAGE_KEY) || LEGACY_KEYS.map(safeLoad).find(Boolean);
  if (!parsed || !Array.isArray(parsed.days) || parsed.days.length !== 7) return defaultState();
  parsed.generalNotes = parsed.generalNotes || "";
  parsed.lastTrainedDay = parsed.lastTrainedDay || "";
  parsed.history = parsed.history || {};
  parsed.days = parsed.days.map((day, i) => ({
    id: day.id || crypto.randomUUID(),
    dayName: day.dayName || DAYS[i],
    workoutDone: !!day.workoutDone,
    lastDoneAt: day.lastDoneAt || null,
    workouts: normalizeWorkouts(day)
  }));
  return parsed;
}

function safeLoad(key) { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch { return null; } }

function loadAuth() {
  const parsed = safeLoad(AUTH_KEY) || {};
  return {
    username: parsed.username || "",
    pin: parsed.pin || "",
    loggedIn: false
  };
}

function persistAuth() {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ username: auth.username, pin: auth.pin }));
  } catch {
    toast("Erro ao salvar acesso.");
  }
}

function setupAuth() {
  const gate = document.getElementById("authGate");
  const title = document.getElementById("authTitle");
  const subtitle = document.getElementById("authSubtitle");
  const form = document.getElementById("authForm");
  const usernameInput = document.getElementById("authUsername");
  const pinInput = document.getElementById("authPin");
  const submit = document.getElementById("authSubmit");
  const firstAccess = !auth.username || !auth.pin;

  title.textContent = firstAccess ? "Criar acesso" : "Login";
  subtitle.textContent = firstAccess
    ? "Defina seu nome de usuario e uma senha de 4 digitos."
    : "Digite seu nome de usuario e senha de 4 digitos para entrar.";
  submit.textContent = firstAccess ? "Criar e entrar" : "Entrar";
  usernameInput.value = firstAccess ? "" : auth.username;

  form.onsubmit = (e) => {
    e.preventDefault();
    const username = usernameInput.value.trim();
    const pin = pinInput.value.trim();
    if (!username) { toast("Informe um nome de usuario."); return; }
    if (!/^\d{4}$/.test(pin)) { toast("A senha precisa ter 4 digitos."); return; }

    if (firstAccess) {
      auth.username = username;
      auth.pin = pin;
      auth.loggedIn = true;
      persistAuth();
      setAppLocked(false);
      render();
      toast("Acesso criado.");
      return;
    }

    if (username !== auth.username || pin !== auth.pin) {
      toast("Usuario ou senha invalidos.");
      return;
    }
    auth.loggedIn = true;
    setAppLocked(false);
    render();
  };

  gate.classList.toggle("hidden", auth.loggedIn);
}

function setAppLocked(locked) {
  const appShell = document.querySelector(".app-shell");
  const nav = document.querySelector(".bottom-nav");
  const gate = document.getElementById("authGate");
  appShell.style.display = locked ? "none" : "";
  nav.style.display = locked ? "none" : "grid";
  gate.classList.toggle("hidden", !locked);
}

function normalizeExercise(ex) {
  const plannedSets = Number(ex.plannedSets || ex.sets || 3) || 3;
  const plannedReps = Number(ex.plannedReps || ex.reps || 10) || 10;
  const plannedKg = Number(ex.plannedKg || ex.kg || 0) || 0;
  const restSec = Number(ex.restSec || REST_DEFAULT) || REST_DEFAULT;
  let sets = Array.isArray(ex.sets) && typeof ex.sets[0] === "object" ? ex.sets : [];
  while (sets.length < plannedSets) sets.push({ id: crypto.randomUUID(), kg: plannedKg, reps: plannedReps, notes: "", done: false, completedAt: null });
  sets = sets.slice(0, plannedSets).map((s) => ({
    id: s.id || crypto.randomUUID(),
    kg: Number(s.kg ?? plannedKg) || 0,
    reps: Number(s.reps ?? plannedReps) || 0,
    notes: s.notes || "",
    done: !!s.done,
    completedAt: s.completedAt || null
  }));
  return {
    id: ex.id || crypto.randomUUID(),
    name: ex.name || "Exercicio",
    muscle: ex.muscle || "",
    plannedSets, plannedReps, plannedKg, restSec,
    notes: ex.notes || "",
    done: sets.every((s) => s.done),
    sessionLogged: !!ex.sessionLogged,
    sets
  };
}

function newWorkout() {
  return { id: crypto.randomUUID(), name: "", done: false, exercises: [] };
}

function normalizeWorkouts(day) {
  if (Array.isArray(day.workouts) && day.workouts.length > 0) {
    return day.workouts.map((w) => ({
      id: w.id || crypto.randomUUID(),
      name: w.name || "",
      done: !!w.done,
      exercises: (Array.isArray(w.exercises) ? w.exercises : []).map(normalizeExercise)
    }));
  }
  const legacyExercises = (Array.isArray(day.exercises) ? day.exercises : []).map(normalizeExercise);
  return [{ id: crypto.randomUUID(), name: day.workoutName || "", done: !!day.workoutDone, exercises: legacyExercises }];
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    toast("Erro ao salvar dados no dispositivo.");
  }
}
function saveRender() { syncAllCompletions(); persist(); render(); }

function setupNav() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => openView(btn.dataset.view));
  });
}

function openView(view) {
  ui.view = view;
  if (view !== "home" && brasiliaClockInterval) {
    clearInterval(brasiliaClockInterval);
    brasiliaClockInterval = null;
  }
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  render();
}

function render() {
  Object.keys(views).forEach((k) => views[k].style.display = k === ui.view ? "block" : "none");
  renderHome();
  renderDays();
  renderWorkout();
  renderHistory();
  renderSettings();
}

function renderHome() {
  const today = getTodayDay();
  const planned = state.days.filter((d) => d.workouts.some((w) => w.exercises.length > 0)).length;
  const done = state.days.filter((d) => d.workoutDone).length;
  views.home.innerHTML = `
    <section class="card clock-card">
      <div class="clock-marquee">
        <div class="clock-track" id="brasiliaClock">Horario de Brasilia --:--:--</div>
      </div>
    </section>
    <section class="card">
      <button class="btn big-btn" id="goToday">Treino de Hoje</button>
      <button class="btn big-btn warning" id="goDays">Meus Treinos</button>
      <button class="btn big-btn edit" id="goHistory">Historico</button>
      <p class="day-progress">Ultimo treino: ${state.lastTrainedDay || "-"}</p>
      <div class="progress-wrap">
        <div class="progress-label">Progresso semanal (${done}/${planned || 0})</div>
        <div class="progress-bar"><div class="progress-fill" style="width:${planned ? Math.round((done / 7) * 100) : 0}%"></div></div>
      </div>
    </section>
    <section class="card"><p class="day-progress">Hoje: ${today.dayName} (${today.workouts.length} treino(s))</p></section>
  `;
  document.getElementById("goToday").onclick = openTodayWorkout;
  document.getElementById("goDays").onclick = () => openView("days");
  document.getElementById("goHistory").onclick = () => openView("history");
  startBrasiliaClock();
}

function renderDays() {
  views.days.innerHTML = `
    <section class="card"><h2>Meus Treinos</h2></section>
    ${state.days.map((d) => {
      const totalExercises = d.workouts.reduce((acc, w) => acc + w.exercises.length, 0);
      const done = d.workouts.reduce((acc, w) => acc + w.exercises.filter((e) => e.done).length, 0);
      return `
      <section class="card">
        <div class="day-head"><h3>${d.dayName}</h3><span class="chip">${d.workoutDone ? "Concluido" : "Pendente"}</span></div>
        <p class="day-progress">${d.workouts.length} treino(s) | ${done}/${totalExercises} exercicios | Ultimo: ${d.lastDoneAt ? fmtDate(d.lastDoneAt) : "-"}</p>
        <div class="exercise-actions">
          <button class="btn open-day" data-id="${d.id}">Abrir</button>
          <button class="btn edit-day" data-id="${d.id}">Editar</button>
          <button class="btn warning dup-day" data-id="${d.id}">Duplicar</button>
          <button class="btn danger clear-day" data-id="${d.id}">Excluir</button>
        </div>
      </section>`;
    }).join("")}
  `;
  views.days.querySelectorAll(".open-day").forEach((b) => b.onclick = () => openDayWorkout(b.dataset.id));
  views.days.querySelectorAll(".edit-day").forEach((b) => b.onclick = () => renameDayWorkout(b.dataset.id));
  views.days.querySelectorAll(".dup-day").forEach((b) => b.onclick = () => duplicateDayToOther(b.dataset.id));
  views.days.querySelectorAll(".clear-day").forEach((b) => b.onclick = () => clearDayWorkout(b.dataset.id));
}

function renderWorkout() {
  const day = state.days.find((d) => d.id === ui.selectedDayId) || state.days[0];
  if (!day) return;
  ui.selectedDayId = day.id;
  const doneExercises = day.workouts.reduce((acc, w) => acc + w.exercises.filter((e) => e.done).length, 0);
  const totalExercises = day.workouts.reduce((acc, w) => acc + w.exercises.length, 0);
  views.workout.innerHTML = `
    <section class="card day-card">
      <div class="day-head"><h3>${day.dayName}</h3><span class="chip">${doneExercises}/${totalExercises}</span></div>
      <p class="day-progress">${doneExercises} de ${totalExercises} exercicios concluidos</p>
      <div class="exercise-actions">
        <button class="btn success" id="toggleDayDone">${day.workoutDone ? "Desmarcar treino" : "Concluir treino"}</button>
        <button class="btn warning" id="addWorkoutBtn">+ Treino no dia</button>
        <button class="btn edit" id="backToDays">Voltar dias</button>
        <button class="btn" id="printDayReport">Print</button>
      </div>
      <div class="exercise-actions">
        <button class="btn edit" id="shareDayReport">Compartilhar</button>
        <span></span><span></span><span></span>
      </div>
    </section>
    <div id="workoutList"></div>
  `;
  document.getElementById("toggleDayDone").onclick = () => { day.workoutDone = !day.workoutDone; if (day.workoutDone) markDayDone(day); saveRender(); };
  document.getElementById("addWorkoutBtn").onclick = () => addWorkout(day.id);
  document.getElementById("backToDays").onclick = () => openView("days");
  document.getElementById("printDayReport").onclick = () => printDayReport(day);
  document.getElementById("shareDayReport").onclick = () => shareDayReport(day);
  const list = document.getElementById("workoutList");
  day.workouts.forEach((workout, index) => list.appendChild(workoutCard(day, workout, index)));
}

function workoutCard(day, workout, index) {
  const box = document.createElement("section");
  box.className = "card";
  const done = workout.exercises.filter((e) => e.done).length;
  box.innerHTML = `
    <div class="day-head"><h3>Treino ${index + 1}</h3><span class="chip">${done}/${workout.exercises.length}</span></div>
    <label>Nome do treino</label>
    <input class="workout-name" value="${escapeHtml(workout.name || "")}" placeholder="Ex: Peito e triceps (manha)" />
    <div class="exercise-actions">
      <button class="btn success workout-done">${workout.done ? "Reabrir treino" : "Concluir treino"}</button>
      <button class="btn warning add-ex">+ Exercicio</button>
      <button class="btn edit dup-workout">Duplicar treino</button>
      <button class="btn danger del-workout">Excluir treino</button>
    </div>
    <div class="inner-ex-list"></div>
  `;
  box.querySelector(".workout-name").oninput = (e) => { workout.name = e.target.value; persist(); };
  box.querySelector(".workout-done").onclick = () => {
    workout.done = !workout.done;
    workout.exercises.forEach((ex) => {
      ex.done = workout.done;
      ex.sets.forEach((s) => { s.done = workout.done; s.completedAt = workout.done ? new Date().toISOString() : null; });
    });
    saveRender();
  };
  box.querySelector(".add-ex").onclick = () => openExerciseModal({ mode: "create", dayId: day.id, workoutId: workout.id });
  box.querySelector(".dup-workout").onclick = () => duplicateWorkout(day.id, workout.id);
  box.querySelector(".del-workout").onclick = () => deleteWorkout(day.id, workout.id);
  const list = box.querySelector(".inner-ex-list");
  workout.exercises.forEach((ex) => list.appendChild(exerciseCard(day, workout, ex)));
  return box;
}

function exerciseCard(day, workout, ex) {
  const timerId = `${day.id}_${workout.id}_${ex.id}`;
  const doneSets = ex.sets.filter((s) => s.done).length;
  ex.done = doneSets === ex.plannedSets;
  const box = document.createElement("section");
  box.className = "card exercise-card";
  box.innerHTML = `
    <div class="exercise-head"><strong>${escapeHtml(ex.name)}${ex.muscle ? ` - ${escapeHtml(ex.muscle)}` : ""}</strong><span class="exercise-meta">${ex.plannedSets}x${ex.plannedReps} • ${ex.plannedKg}kg • ${ex.restSec}s</span></div>
    <p class="exercise-progress">${doneSets} de ${ex.plannedSets} series concluidas</p>
    <p class="exercise-notes">${escapeHtml(ex.notes || "Sem observacoes")}</p>
    <div class="timer-view ${timers[timerId]?.remaining === 0 ? "finished" : ""}" id="timer_${timerId}">${timerText(timerId, ex.restSec)}</div>
    <div class="exercise-actions">
      <button class="btn timer-start">Iniciar</button><button class="btn timer-pause">Pausar</button><button class="btn timer-reset">Reset</button><button class="btn timer-continue">Continuar</button>
    </div>
    <div class="sets-list"></div>
    <div class="exercise-actions">
      <button class="btn success ex-done">${ex.done ? "Reabrir" : "Concluir"}</button>
      <button class="btn edit ex-edit">Editar</button>
      <button class="btn warning ex-dup">Duplicar</button>
      <button class="btn move-up">Subir</button>
    </div>
    <div class="exercise-actions">
      <button class="btn add-series">+ Serie</button>
      <button class="btn move-down">Descer</button>
      <button class="btn danger ex-del">Excluir</button>
      <span></span>
    </div>
  `;
  const timerView = box.querySelector(".timer-view");
  box.querySelector(".timer-start").onclick = () => startTimer(timerId, timerView, ex.restSec);
  box.querySelector(".timer-pause").onclick = () => pauseTimer(timerId);
  box.querySelector(".timer-continue").onclick = () => continueTimer(timerId, timerView, ex.restSec);
  box.querySelector(".timer-reset").onclick = () => { resetTimer(timerId, ex.restSec); timerView.textContent = timerText(timerId, ex.restSec); timerView.classList.remove("finished"); };
  box.querySelector(".ex-done").onclick = () => toggleExerciseDone(day, ex);
  box.querySelector(".ex-edit").onclick = () => openExerciseModal({ mode: "edit", dayId: day.id, workoutId: workout.id, exerciseId: ex.id });
  box.querySelector(".ex-dup").onclick = () => duplicateExercise(ex, day.id, workout.id);
  box.querySelector(".move-up").onclick = () => moveExercise(day.id, workout.id, ex.id, -1);
  box.querySelector(".move-down").onclick = () => moveExercise(day.id, workout.id, ex.id, 1);
  box.querySelector(".add-series").onclick = () => addSeries(ex);
  box.querySelector(".ex-del").onclick = () => { if (confirm("Excluir exercicio?")) { workout.exercises = workout.exercises.filter((i) => i.id !== ex.id); stopTimer(timerId); saveRender(); } };
  const setsList = box.querySelector(".sets-list");
  ex.sets.forEach((set, idx) => setsList.appendChild(setCard(day, ex, set, idx, timerId, timerView)));
  return box;
}

function setCard(day, ex, set, idx, timerId, timerView) {
  const nextIndex = ex.sets.findIndex((s) => !s.done);
  const row = document.createElement("div");
  row.className = `set-row ${set.done ? "done" : ""} ${nextIndex === idx ? "next" : ""}`;
  row.innerHTML = `
    <div class="set-head"><strong>Serie ${idx + 1}</strong><span>${set.done ? "Concluida" : nextIndex === idx ? "Proxima" : "Pendente"}</span></div>
    <div class="set-grid">
      <label>Peso<input type="number" step="0.5" min="0" value="${set.kg}" class="set-kg-input" /></label>
      <label>Reps<input type="number" min="0" value="${set.reps}" class="set-reps-input" /></label>
    </div>
    <label class="set-done-line"><input type="checkbox" class="set-done-checkbox" ${set.done ? "checked" : ""} /> Serie completada</label>
    <label>Obs<input value="${escapeHtml(set.notes || "")}" class="set-notes-input" /></label>
    <div class="set-actions"><button class="btn success finish-set">${set.done ? "Reabrir serie" : "Concluir serie"}</button><button class="btn timer-set">Timer</button></div>
    <button class="btn danger del-set">Excluir serie</button>
  `;
  row.querySelector(".set-kg-input").oninput = (e) => { set.kg = Number(e.target.value) || 0; persist(); };
  row.querySelector(".set-reps-input").oninput = (e) => { set.reps = Number(e.target.value) || 0; persist(); };
  row.querySelector(".set-notes-input").oninput = (e) => { set.notes = e.target.value; persist(); };
  const applySetDone = (value) => {
    set.done = value;
    set.completedAt = set.done ? new Date().toISOString() : null;
    if (set.done) { resetTimer(timerId, ex.restSec); startTimer(timerId, timerView, ex.restSec); toast("Serie concluida."); }
    saveRender();
  };
  row.querySelector(".set-done-checkbox").onclick = (e) => applySetDone(e.target.checked);
  row.querySelector(".timer-set").onclick = () => startTimer(timerId, timerView, ex.restSec);
  row.querySelector(".del-set").onclick = () => deleteSeries(ex, set.id);
  row.querySelector(".finish-set").onclick = () => applySetDone(!set.done);
  return row;
}

function renderHistory() {
  const names = Object.keys(state.history);
  views.history.innerHTML = `<section class="card"><h2>Historico / Evolucao</h2></section>` + (names.length ? names.map((name) => {
    const arr = state.history[name];
    const last = arr[arr.length - 1];
    const prev = arr[arr.length - 2];
    const diff = prev ? last.topKg - prev.topKg : 0;
    return `<section class="card"><p>${escapeHtml(name)} | Ultima: ${last.topKg}kg x ${last.avgReps} reps | Melhor: ${Math.max(...arr.map((i) => i.topKg))}kg</p><p>${prev ? `Anterior: ${prev.topKg}kg x ${prev.avgReps} reps | Evolucao: ${diff >= 0 ? "+" : ""}${diff}kg` : "Sem treino anterior."}</p></section>`;
  }).join("") : `<section class="card"><p>Nenhum historico ainda.</p></section>`);
}

function renderSettings() {
  views.settings.innerHTML = `
    <section class="card">
      <h2>Configuracoes</h2>
      <label>Observacoes gerais</label>
      <textarea id="generalNotes" rows="3">${escapeHtml(state.generalNotes)}</textarea>
      <button class="danger-btn" id="resetAll">Resetar aplicativo</button>
    </section>
  `;
  document.getElementById("generalNotes").oninput = (e) => { state.generalNotes = e.target.value; persist(); };
  document.getElementById("resetAll").onclick = () => {
    if (!confirm("Tem certeza que deseja apagar todos os treinos, exercicios e historico?")) return;
    Object.keys(timers).forEach(stopTimer);
    Object.assign(state, defaultState());
    ui.selectedDayId = state.days[0].id;
    saveRender();
  };
}

function openTodayWorkout() {
  const today = getTodayDay();
  ui.selectedDayId = today.id;
  if (!today.workouts.some((w) => w.exercises.length > 0 || w.name)) {
    if (confirm("Nenhum treino cadastrado para hoje. Deseja criar agora?")) openView("workout"); else return;
  }
  openView("workout");
}

function openDayWorkout(id) { ui.selectedDayId = id; openView("workout"); }

function renameDayWorkout(id) {
  const d = state.days.find((x) => x.id === id);
  if (!d) return;
  const name = prompt("Nome do treino principal do dia:", d.workouts[0]?.name || "");
  if (name === null) return;
  const clean = name.trim();
  if (!clean && d.workouts.some((w) => w.exercises.length > 0)) {
    toast("Defina um nome para o treino deste dia.");
    return;
  }
  if (!d.workouts.length) d.workouts.push(newWorkout());
  d.workouts[0].name = clean;
  saveRender();
}

function clearDayWorkout(id) {
  const d = state.days.find((x) => x.id === id);
  if (!d) return;
  if (!confirm("Excluir treino deste dia?")) return;
  d.workouts.forEach((w) => w.exercises.forEach((e) => stopTimer(`${d.id}_${w.id}_${e.id}`)));
  d.workoutDone = false;
  d.lastDoneAt = null;
  d.workouts = [newWorkout()];
  saveRender();
}

function duplicateDayToOther(sourceId) {
  const source = state.days.find((d) => d.id === sourceId);
  if (!source) return;
  const options = state.days.filter((d) => d.id !== sourceId).map((d, i) => `${i + 1}. ${d.dayName}`).join("\n");
  const choice = Number(prompt(`Duplicar treino para qual dia?\n${options}`, "1"));
  if (!choice) return;
  const target = state.days.filter((d) => d.id !== sourceId)[choice - 1];
  if (!target) return;
  target.workouts = source.workouts.map((w) => ({
    id: crypto.randomUUID(),
    name: w.name,
    done: false,
    exercises: w.exercises.map((e) => normalizeExercise({
      ...e, id: crypto.randomUUID(), done: false, sessionLogged: false,
      sets: e.sets.map((s) => ({ ...s, id: crypto.randomUUID(), done: false, completedAt: null }))
    }))
  }));
  target.workoutDone = false;
  target.lastDoneAt = null;
  toast(`Treino duplicado para ${target.dayName}.`);
  saveRender();
}

function toggleExerciseDone(day, ex) {
  ex.done = !ex.done;
  ex.sets.forEach((s) => { s.done = ex.done; s.completedAt = ex.done ? new Date().toISOString() : null; });
  if (ex.done && !ex.sessionLogged) { logExerciseSession(ex); ex.sessionLogged = true; }
  if (!ex.done) ex.sessionLogged = false;
  saveRender();
}

function duplicateExercise(ex, sourceDayId, sourceWorkoutId) {
  const options = state.days.map((d, i) => `${i + 1}. ${d.dayName}`).join("\n");
  const choice = Number(prompt(`Duplicar exercicio para qual dia?\n${options}`, "1"));
  if (!choice) return;
  const target = state.days[choice - 1];
  if (!target) return;
  const targetWorkout = target.workouts[0] || (target.workouts.push(newWorkout()), target.workouts[0]);
  targetWorkout.exercises.push(normalizeExercise({
    ...ex, id: crypto.randomUUID(), done: false, sessionLogged: false,
    sets: ex.sets.map((s) => ({ ...s, id: crypto.randomUUID(), done: false, completedAt: null }))
  }));
  if (target.id === sourceDayId && targetWorkout.id === sourceWorkoutId) toast("Exercicio duplicado no mesmo treino.");
  else toast(`Exercicio duplicado para ${target.dayName}.`);
  saveRender();
}

function moveExercise(dayId, workoutId, exId, step) {
  const day = state.days.find((d) => d.id === dayId);
  if (!day) return;
  const workout = day.workouts.find((w) => w.id === workoutId);
  if (!workout) return;
  const i = workout.exercises.findIndex((e) => e.id === exId);
  if (i < 0) return;
  const t = i + step;
  if (t < 0 || t >= workout.exercises.length) return;
  [workout.exercises[i], workout.exercises[t]] = [workout.exercises[t], workout.exercises[i]];
  saveRender();
}

function setupExerciseModal() {
  const modal = document.getElementById("exerciseModal");
  const form = document.getElementById("exerciseForm");
  document.getElementById("closeExerciseModal").onclick = () => modal.classList.add("hidden");
  document.getElementById("saveAndAddAnotherBtn").onclick = () => saveExerciseForm(true);
  form.onsubmit = (e) => { e.preventDefault(); saveExerciseForm(false); };
}

function openExerciseModal({ mode, dayId, workoutId = null, exerciseId = null }) {
  const modal = document.getElementById("exerciseModal");
  const form = document.getElementById("exerciseForm");
  formState.mode = mode;
  formState.dayId = dayId;
  formState.workoutId = workoutId;
  formState.exerciseId = exerciseId;
  const day = state.days.find((d) => d.id === dayId);
  const workout = day.workouts.find((w) => w.id === workoutId) || day.workouts[0];
  const ex = exerciseId ? workout.exercises.find((e) => e.id === exerciseId) : null;
  document.getElementById("exerciseModalTitle").textContent = mode === "edit" ? "Editar Exercicio" : "Novo Exercicio";
  form.elements.name.value = ex?.name || "";
  form.elements.muscle.value = ex?.muscle || "";
  form.elements.plannedSets.value = ex?.plannedSets || 3;
  form.elements.plannedReps.value = ex?.plannedReps || 10;
  form.elements.plannedKg.value = ex?.plannedKg || 0;
  form.elements.restSec.value = ex?.restSec || 60;
  form.elements.notes.value = ex?.notes || "";
  document.getElementById("saveAndAddAnotherBtn").style.display = mode === "create" ? "block" : "none";
  modal.classList.remove("hidden");
}

function saveExerciseForm(andAddAnother) {
  const form = document.getElementById("exerciseForm");
  const day = state.days.find((d) => d.id === formState.dayId);
  if (!day) return;
  const workout = day.workouts.find((w) => w.id === formState.workoutId) || day.workouts[0];
  if (!workout) return;
  const payload = {
    name: form.elements.name.value.trim(),
    muscle: form.elements.muscle.value.trim(),
    plannedSets: Math.max(1, Number(form.elements.plannedSets.value) || 3),
    plannedReps: Math.max(1, Number(form.elements.plannedReps.value) || 10),
    plannedKg: Math.max(0, Number(form.elements.plannedKg.value) || 0),
    restSec: Math.max(5, Number(form.elements.restSec.value) || 60),
    notes: form.elements.notes.value.trim()
  };
  if (!payload.name) { toast("Informe o nome do exercicio."); return; }
  if (formState.mode === "edit") {
    const ex = workout.exercises.find((e) => e.id === formState.exerciseId);
    if (!ex) return;
    const n = normalizeExercise({ ...ex, ...payload });
    Object.keys(ex).forEach((k) => delete ex[k]); Object.assign(ex, n);
    document.getElementById("exerciseModal").classList.add("hidden");
    toast("Exercicio atualizado.");
  } else {
    workout.exercises.push(normalizeExercise(payload));
    if (!andAddAnother) document.getElementById("exerciseModal").classList.add("hidden");
    else { form.elements.name.value = ""; form.elements.notes.value = ""; form.elements.name.focus(); }
    toast(andAddAnother ? "Exercicio salvo. Cadastre o proximo." : "Exercicio adicionado.");
  }
  saveRender();
}

function syncAllCompletions() { state.days.forEach(syncDayCompletion); }
function syncDayCompletion(day) {
  const prevDone = day.workoutDone;
  day.workouts.forEach((workout) => {
    workout.exercises.forEach((e) => {
      const doneSets = e.sets.filter((s) => s.done).length;
      e.done = doneSets === e.plannedSets;
      if (e.done && !e.sessionLogged) { logExerciseSession(e); e.sessionLogged = true; }
      if (!e.done) e.sessionLogged = false;
    });
    workout.done = workout.exercises.length > 0 && workout.exercises.every((e) => e.done);
  });
  const allExercises = day.workouts.flatMap((w) => w.exercises);
  if (allExercises.length === 0) { day.workoutDone = false; return; }
  const allDone = allExercises.every((e) => e.done);
  day.workoutDone = allDone;
  if (allDone && !prevDone) markDayDone(day);
}

function markDayDone(day) {
  day.lastDoneAt = new Date().toISOString();
  state.lastTrainedDay = `${day.dayName}${day.workouts[0]?.name ? ` (${day.workouts[0].name})` : ""}`;
}

function logExerciseSession(ex) {
  const fin = ex.sets.filter((s) => s.done);
  if (!fin.length) return;
  if (!state.history[ex.name]) state.history[ex.name] = [];
  state.history[ex.name].push({
    date: new Date().toISOString(),
    sets: fin.map((s) => ({ kg: s.kg, reps: s.reps, notes: s.notes || "" })),
    topKg: Math.max(...fin.map((s) => s.kg)),
    avgReps: Math.round(fin.reduce((a, s) => a + s.reps, 0) / fin.length)
  });
}

function timerText(id, fallback) { const r = timers[id]?.remaining ?? fallback ?? REST_DEFAULT; return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`; }
function startTimer(id, view, sec) {
  if (!timers[id]) timers[id] = { remaining: sec || REST_DEFAULT, interval: null };
  if (timers[id].remaining <= 0) timers[id].remaining = sec || REST_DEFAULT;
  if (timers[id].interval) return;
  timers[id].interval = setInterval(() => tickTimer(id, view, sec), 1000);
}
function continueTimer(id, view, sec) { if (!timers[id] || timers[id].interval || timers[id].remaining <= 0) return; timers[id].interval = setInterval(() => tickTimer(id, view, sec), 1000); }
function tickTimer(id, view, sec) {
  timers[id].remaining -= 1;
  view.textContent = timerText(id, sec);
  if (timers[id].remaining <= 0) {
    timers[id].remaining = 0;
    view.textContent = timerText(id, sec);
    view.classList.add("finished");
    pauseTimer(id);
    toast("Descanso finalizado.");
    if (navigator.vibrate) navigator.vibrate([160, 80, 160]);
  }
}
function pauseTimer(id) { if (!timers[id]) return; clearInterval(timers[id].interval); timers[id].interval = null; }
function resetTimer(id, sec) { if (!timers[id]) timers[id] = { remaining: sec || REST_DEFAULT, interval: null }; pauseTimer(id); timers[id].remaining = sec || REST_DEFAULT; }
function stopTimer(id) { if (!timers[id]) return; clearInterval(timers[id].interval); delete timers[id]; }

function getTodayDay() {
  const js = new Date().getDay();
  const map = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 0: 6 };
  return state.days[map[js]];
}
function fmtDate(iso) { const d = new Date(iso); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; }
function toast(message) { const t = document.createElement("div"); t.className = "toast"; t.textContent = message; document.body.appendChild(t); setTimeout(() => t.remove(), 1600); }
function escapeHtml(v) { return String(v).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;"); }
function preventDoubleTapZoom() { let lastTouch = 0; document.addEventListener("touchend", (e) => { const n = Date.now(); if (n - lastTouch <= 300) e.preventDefault(); lastTouch = n; }, { passive: false }); }
function registerSW() { if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {}); }
function getBrasiliaTimeText() {
  const now = new Date();
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(now);
  return `Horario de Brasilia ${time}`;
}
function startBrasiliaClock() {
  const el = document.getElementById("brasiliaClock");
  if (!el) return;
  const update = () => {
    const current = document.getElementById("brasiliaClock");
    if (!current) return;
    current.textContent = `${getBrasiliaTimeText()} - ${getBrasiliaTimeText()} - ${getBrasiliaTimeText()}`;
  };
  if (brasiliaClockInterval) clearInterval(brasiliaClockInterval);
  update();
  brasiliaClockInterval = setInterval(update, 1000);
}

function buildDaySummary(day) {
  const lines = [];
  day.workouts.forEach((workout, wIdx) => {
    const workoutName = workout.name || `Treino ${wIdx + 1}`;
    lines.push(`\n${workoutName}`);
    workout.exercises.forEach((ex) => {
      const doneSets = ex.sets.filter((s) => s.done).length;
      lines.push(`- ${ex.name}: ${doneSets}/${ex.sets.length} series`);
      ex.sets.forEach((set, idx) => {
        lines.push(`  Serie ${idx + 1}: ${set.done ? "Concluida" : "Pendente"} (${set.kg}kg x ${set.reps})`);
      });
    });
  });
  return lines.join("\n");
}

function shareDayReport(day) {
  const header = `Smartplaceacademy - ${day.dayName} - ${fmtDate(new Date().toISOString())}`;
  const text = `${header}\n${buildDaySummary(day)}`;
  if (navigator.share) {
    navigator.share({ title: "Resumo de treino", text }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(text).then(() => toast("Resumo copiado.")).catch(() => toast("Compartilhamento indisponivel."));
}

function printDayReport(day) {
  const win = window.open("", "_blank");
  if (!win) { toast("Permita popup para gerar o print."); return; }
  const date = fmtDate(new Date().toISOString());
  const sections = day.workouts.map((workout, wIdx) => {
    const workoutName = workout.name || `Treino ${wIdx + 1}`;
    const exHtml = workout.exercises.map((ex) => {
      const doneSets = ex.sets.filter((s) => s.done).length;
      const sets = ex.sets.map((set, idx) => `<li>Serie ${idx + 1}: ${set.done ? "Concluida" : "Pendente"} (${set.kg}kg x ${set.reps})</li>`).join("");
      return `<div class="ex"><h4>${escapeHtml(ex.name)} (${doneSets}/${ex.sets.length})</h4><ul>${sets}</ul></div>`;
    }).join("");
    return `<section><h3>${escapeHtml(workoutName)}</h3>${exHtml || "<p>Sem exercicios.</p>"}</section>`;
  }).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Resumo ${escapeHtml(day.dayName)}</title>
  <style>
  body{font-family:Arial,sans-serif;padding:16px;color:#0f1f3d} .head{display:flex;align-items:center;gap:10px;border-bottom:2px solid #2f73ff;padding-bottom:10px;margin-bottom:12px}
  img{width:46px;height:46px;border-radius:10px} h1{font-size:20px;margin:0} h2{font-size:14px;margin:4px 0 0;color:#2f73ff}
  section{margin:12px 0;padding:10px;border:1px solid #dbe4ff;border-radius:10px} h3{margin:0 0 8px;color:#12306e} h4{margin:0 0 4px}
  ul{margin:6px 0 0 18px;padding:0} li{margin:2px 0}
  </style></head><body>
  <div class="head"><img src="${APP_LOGO_URL}" alt="Logo"/><div><h1>Smartplaceacademy</h1><h2>${escapeHtml(day.dayName)} - ${date}</h2></div></div>
  ${sections}
  <script>window.onload=function(){window.print();}</script>
  </body></html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

function addSeries(ex) {
  ex.plannedSets += 1;
  ex.sets.push({
    id: crypto.randomUUID(),
    kg: ex.plannedKg,
    reps: ex.plannedReps,
    notes: "",
    done: false,
    completedAt: null
  });
  toast("Serie adicionada.");
  saveRender();
}

function deleteSeries(ex, setId) {
  if (ex.sets.length <= 1) {
    toast("O exercicio precisa ter ao menos 1 serie.");
    return;
  }
  if (!confirm("Excluir esta serie?")) return;
  ex.sets = ex.sets.filter((s) => s.id !== setId);
  ex.plannedSets = ex.sets.length;
  toast("Serie excluida.");
  saveRender();
}

function addWorkout(dayId) {
  const day = state.days.find((d) => d.id === dayId);
  if (!day) return;
  day.workouts.push(newWorkout());
  toast("Novo treino adicionado ao dia.");
  saveRender();
}

function deleteWorkout(dayId, workoutId) {
  const day = state.days.find((d) => d.id === dayId);
  if (!day) return;
  if (day.workouts.length <= 1) {
    toast("Mantenha ao menos 1 treino no dia.");
    return;
  }
  if (!confirm("Excluir este treino do dia?")) return;
  const workout = day.workouts.find((w) => w.id === workoutId);
  if (workout) workout.exercises.forEach((e) => stopTimer(`${day.id}_${workout.id}_${e.id}`));
  day.workouts = day.workouts.filter((w) => w.id !== workoutId);
  saveRender();
}

function duplicateWorkout(dayId, workoutId) {
  const day = state.days.find((d) => d.id === dayId);
  if (!day) return;
  const source = day.workouts.find((w) => w.id === workoutId);
  if (!source) return;
  day.workouts.push({
    id: crypto.randomUUID(),
    name: source.name ? `${source.name} (copia)` : "",
    done: false,
    exercises: source.exercises.map((e) => normalizeExercise({
      ...e,
      id: crypto.randomUUID(),
      done: false,
      sessionLogged: false,
      sets: e.sets.map((s) => ({ ...s, id: crypto.randomUUID(), done: false, completedAt: null }))
    }))
  });
  toast("Treino duplicado no mesmo dia.");
  saveRender();
}
