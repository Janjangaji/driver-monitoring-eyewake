// =============================================================
// DRIVER MONITORING EYEWAKE - WEBSITE SPLIT FILE VERSION
// Versi ini:
// 1. Menghapus panel pengaturan rule BPM dari dashboard.
// 2. Tetap membaca threshold BPM dari Firebase untuk ditampilkan.
// 3. Membuat kartu sensor menjadi merah jika status sensor = Microsleep.
// 4. Hanya menampilkan histori microsleep dan mode pengujian.
// =============================================================

const firebaseConfig = {
  apiKey: "AIzaSyCxGUL6WfZzzn3W_phwlMn6kNChyo7lmDA",
  databaseURL: "https://driver-monitoring-6e4df-default-rtdb.asia-southeast1.firebasedatabase.app/"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

const DEFAULT_MALE_THRESHOLD = 65;
const DEFAULT_FEMALE_THRESHOLD = 63;
const DEFAULT_BPM_DURATION_MS = 5000;

let currentData = {};
let lastStatus = "Normal";
let microData = [];
let testData = [];
let testTimer = null;
let testSecond = 0;
let isTestOpen = false;
let isTesting = false;

let activeDriver = {
  name: "",
  gender: "",
  activeThreshold: null
};

let bpmRules = {
  maleThreshold: DEFAULT_MALE_THRESHOLD,
  femaleThreshold: DEFAULT_FEMALE_THRESHOLD,
  durationMs: DEFAULT_BPM_DURATION_MS
};

function el(id) {
  return document.getElementById(id);
}

function genderLabel(gender) {
  if (gender === "pria") return "Laki-Laki";
  if (gender === "perempuan") return "Perempuan";
  return "-";
}

function getActiveThreshold(gender = activeDriver.gender) {
  if (gender === "perempuan") return Number(bpmRules.femaleThreshold);
  return Number(bpmRules.maleThreshold);
}

function formatBpm(value) {
  if (value === false) return "false";
  if (value === null || value === undefined || value === "") return "-";
  return value;
}

function showPopup(message, isError = true) {
  const popup = el("popup");
  popup.innerText = message;
  popup.style.background = isError ? "#dc2626" : "#16a34a";
  popup.style.display = "block";
  setTimeout(() => {
    popup.style.display = "none";
  }, 3000);
}

function formatTimer(second) {
  const minute = Math.floor(second / 60);
  const sec = second % 60;
  return `${String(minute).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function updateRuleTexts() {
  const male = Number(bpmRules.maleThreshold);
  const female = Number(bpmRules.femaleThreshold);
  const active = getActiveThreshold();
  const gender = genderLabel(activeDriver.gender);

  el("startRulePreview").innerText = `Rule BPM: Laki-Laki < ${male}, Perempuan < ${female}`;
  el("bpmRuleText").innerText = activeDriver.gender ? `Rule ${gender}: BPM < ${active}` : "Rule: -";
}

function updateDriverTexts() {
  const gender = genderLabel(activeDriver.gender);
  const active = getActiveThreshold();
  el("driverInfo").innerText = `Driver: ${activeDriver.name || "-"} | ${gender} | Rule BPM < ${active}`;
  el("testDriverInfo").innerText = `Penguji: ${activeDriver.name || "-"} | ${gender} | Rule BPM < ${active}`;
}

function setSensorCardState(cardId, active, infoId, infoTextDefault, infoTextAlert = "Microsleep") {
  const card = el(cardId);
  const info = el(infoId);

  if (!card || !info) return;

  if (active) {
    card.classList.add("active-alert");
    info.innerText = infoTextAlert;
  } else {
    card.classList.remove("active-alert");
    info.innerText = infoTextDefault;
  }
}

setInterval(() => {
  el("clock").innerText = new Date().toLocaleString("id-ID");
}, 1000);

function loadBpmRules() {
  db.ref("settings/rules/bpm").on("value", (snap) => {
    const data = snap.val() || {};

    bpmRules.maleThreshold = Number(data.male_threshold ?? DEFAULT_MALE_THRESHOLD);

    let firebaseFemaleThreshold = Number(data.female_threshold ?? DEFAULT_FEMALE_THRESHOLD);

    if (!firebaseFemaleThreshold || firebaseFemaleThreshold === 45) {
      firebaseFemaleThreshold = 63;

      db.ref("settings/rules/bpm").update({
        female_threshold: 63,
        updated_at: new Date().toISOString()
      });
    }

    bpmRules.femaleThreshold = firebaseFemaleThreshold;
    bpmRules.durationMs = Number(data.duration_ms ?? DEFAULT_BPM_DURATION_MS);

    if (activeDriver.gender) {
      activeDriver.activeThreshold = getActiveThreshold();
      publishDriverProfile(false);
    }

    updateRuleTexts();
    updateDriverTexts();
  });
}

function loadLastDriverForm() {
  const savedName = localStorage.getItem("driver_name") || "";
  const savedGender = localStorage.getItem("driver_gender") || "";

  el("driverName").value = savedName;
  el("driverGender").value = savedGender;
}

function publishDriverProfile(showSuccess = true) {
  if (!activeDriver.name || !activeDriver.gender) return;

  activeDriver.activeThreshold = getActiveThreshold();

  db.ref("settings/driver").set({
    name: activeDriver.name,
    gender: activeDriver.gender,
    gender_label: genderLabel(activeDriver.gender),
    active_bpm_threshold: activeDriver.activeThreshold,
    bpm_rule_duration_ms: DEFAULT_BPM_DURATION_MS,
    updated_at: new Date().toISOString()
  }).then(() => {
    return db.ref("settings/rules/bpm").update({
      active_gender: activeDriver.gender,
      active_threshold: activeDriver.activeThreshold,
      duration_ms: DEFAULT_BPM_DURATION_MS,
      updated_at: new Date().toISOString()
    });
  }).then(() => {
    if (showSuccess) showPopup("Profil driver tersimpan", false);
  }).catch((error) => {
    showPopup(`Gagal simpan profil: ${error.message}`);
  });
}

function startMonitoringSession() {
  const name = el("driverName").value.trim();
  const gender = el("driverGender").value;

  if (!name) {
    showPopup("Nama wajib diisi");
    return;
  }

  if (!gender) {
    showPopup("Jenis kelamin wajib dipilih");
    return;
  }

  activeDriver = {
    name: name,
    gender: gender,
    activeThreshold: getActiveThreshold(gender)
  };

  localStorage.setItem("driver_name", name);
  localStorage.setItem("driver_gender", gender);

  publishDriverProfile(true);
  updateRuleTexts();
  updateDriverTexts();

  el("startScreen").classList.add("hidden");
  el("appScreen").classList.remove("hidden");
}

function changeDriver() {
  if (isTesting) stopTest();
  el("appScreen").classList.add("hidden");
  el("startScreen").classList.remove("hidden");
}

el("driverGender").addEventListener("change", () => {
  const selectedGender = el("driverGender").value;
  const active = getActiveThreshold(selectedGender);
  const label = genderLabel(selectedGender);

  if (!selectedGender) {
    el("startRulePreview").innerText = `Rule BPM: Laki-Laki < ${bpmRules.maleThreshold}, Perempuan < ${bpmRules.femaleThreshold}`;
    return;
  }

  el("startRulePreview").innerText = `Rule aktif ${label}: BPM < ${active} selama ≥ 5 detik`;
});

db.ref("monitoring").on("value", (snap) => {
  const data = snap.val();

  if (!data) {
    el("status").innerText = "No Data";
    return;
  }

  currentData = data;

  el("bpm").innerText = formatBpm(data.bpm);
  el("tilt").innerText = data.kemiringan ?? "-";
  el("eye").innerText = data.mata ?? "-";

  const pulseMicrosleep = data.status_pulse === "Microsleep" || data.status_pulse_system === "Microsleep";
  const headMicrosleep = data.status_head === "Microsleep";
  const eyeMicrosleep = data.status_eye === "Microsleep";

  setSensorCardState("cardBpm", pulseMicrosleep, "bpmRuleText", `Rule ${genderLabel(activeDriver.gender)}: BPM < ${getActiveThreshold()}`, "Pulse Microsleep");
  setSensorCardState("cardTilt", headMicrosleep, "tiltInfo", "Pitch", "Head Microsleep");
  setSensorCardState("cardEye", eyeMicrosleep, "eyeInfo", "Status mata", "Eye Microsleep");

  const statusText = data.status || "-";
  const statusElement = el("status");
  const statusCard = el("statusCard");

  statusElement.innerText = statusText;

  if (statusText === "Microsleep") {
    statusElement.className = "value danger";
    statusCard.style.background = "linear-gradient(135deg, #7f1d1d, #ef4444)";
    document.body.style.background = "linear-gradient(135deg, #1f0000, #7f1d1d)";
  } else {
    statusElement.className = "value normal";
    statusCard.style.background = "rgba(255, 255, 255, 0.05)";
    document.body.style.background = "linear-gradient(135deg, #020617, #0f172a)";
  }

  if (statusText === "Microsleep" && lastStatus !== "Microsleep") {
    showPopup("🚨 MICROSLEEP!");
    el("alarm").play().catch(() => {});
  }

  lastStatus = statusText;
});

function renderMicrosleepHistory(data) {
  let html = `
    <tr>
      <th>Waktu</th>
      <th>Nama</th>
      <th>Gender</th>
      <th>BPM</th>
      <th>Kemiringan</th>
      <th>Mata</th>
      <th>Status</th>
      <th>Aksi</th>
    </tr>
  `;

  if (!data.length) {
    html += `
      <tr>
        <td colspan="8">Belum ada histori microsleep</td>
      </tr>
    `;
    el("microTable").innerHTML = html;
    return;
  }

  [...data].reverse().forEach((row) => {
    html += `
      <tr>
        <td>${row.datetime || row.timestamp || "-"}</td>
        <td>${row.driver_name || row.nama || activeDriver.name || "-"}</td>
        <td>${row.driver_gender || row.gender || genderLabel(activeDriver.gender)}</td>
        <td>${formatBpm(row.bpm)}</td>
        <td>${row.kemiringan ?? "-"}</td>
        <td>${row.mata ?? "-"}</td>
        <td>${row.status || "-"}</td>
        <td><button class="delete" onclick="deleteItem('history_microsleep', '${row.key}')">X</button></td>
      </tr>
    `;
  });

  el("microTable").innerHTML = html;
}

db.ref("history_microsleep").limitToLast(30).on("value", (snap) => {
  microData = [];

  snap.forEach((child) => {
    const item = child.val() || {};
    item.key = child.key;
    microData.push(item);
  });

  renderMicrosleepHistory(microData);
});

function deleteItem(path, key) {
  db.ref(`${path}/${key}`).remove();
}

function clearHistory(path) {
  if (confirm("Hapus semua histori microsleep?")) {
    db.ref(path).remove();
  }
}

function downloadExcel(data, fileName = "history") {
  if (!data || !data.length) {
    showPopup("Data masih kosong");
    return;
  }

  const exportData = data.map((row) => ({
    waktu: row.datetime || row.timestamp || "-",
    nama: row.driver_name || row.nama || activeDriver.name || "-",
    jenis_kelamin: row.driver_gender || row.gender || genderLabel(activeDriver.gender),
    bpm: formatBpm(row.bpm),
    kemiringan: row.kemiringan ?? "-",
    mata: row.mata ?? "-",
    status_pulse: row.status_pulse || "-",
    status_head: row.status_head || "-",
    status_eye: row.status_eye || "-",
    status: row.status || "-"
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Data");
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
}

function toggleTest() {
  isTestOpen = !isTestOpen;

  if (isTestOpen) {
    el("testMode").classList.remove("hidden");
    el("btnTest").innerText = "⬅️ Tutup Mode Pengujian";
  } else {
    el("testMode").classList.add("hidden");
    el("btnTest").innerText = "🧪 Mode Pengujian";
  }
}

function startTest() {
  if (!activeDriver.name || !activeDriver.gender) {
    showPopup("Isi nama dan jenis kelamin dulu");
    return;
  }

  if (isTesting) {
    showPopup("Mode pengujian sudah berjalan");
    return;
  }

  testData = [];
  testSecond = 0;
  isTesting = true;
  el("timer").innerText = "00:00";
  showPopup("Mode pengujian dimulai", false);

  testTimer = setInterval(() => {
    testSecond++;
    el("timer").innerText = formatTimer(testSecond);

    testData.push({
      nama: activeDriver.name,
      jenis_kelamin: genderLabel(activeDriver.gender),
      rule_bpm_aktif: `< ${getActiveThreshold()}`,
      waktu: new Date().toLocaleString("id-ID"),
      bpm: formatBpm(currentData.bpm),
      kemiringan: currentData.kemiringan ?? "-",
      mata: currentData.mata ?? "-",
      status_pulse: currentData.status_pulse || "-",
      status_head: currentData.status_head || "-",
      status_eye: currentData.status_eye || "-",
      status: currentData.status || "-"
    });
  }, 1000);
}

function stopTest() {
  if (testTimer) {
    clearInterval(testTimer);
    testTimer = null;
  }

  if (!isTesting && !testData.length) {
    return;
  }

  isTesting = false;

  if (!testData.length) {
    showPopup("Belum ada data pengujian");
    return;
  }

  const safeName = (activeDriver.name || "penguji").replace(/[^a-z0-9_-]/gi, "_");
  const date = new Date().toISOString().slice(0, 10);
  const worksheet = XLSX.utils.json_to_sheet(testData);
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(workbook, worksheet, "Pengujian");
  XLSX.writeFile(workbook, `Pengujian_${safeName}_${date}.xlsx`);

  showPopup("Download pengujian berhasil", false);
}

loadLastDriverForm();
loadBpmRules();
updateRuleTexts();
