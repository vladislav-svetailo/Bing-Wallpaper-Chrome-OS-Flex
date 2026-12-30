document.addEventListener("DOMContentLoaded", () => {
  const t = (key, subs) => chrome.i18n.getMessage(key, subs) || key;

  const monthSelect = document.getElementById("monthSelect");
  const yearSelect = document.getElementById("yearSelect");
  const todayBtn = document.getElementById("todayBtn");
  const previewEl = document.getElementById("preview");
  const dateBadgeEl = document.getElementById("dateBadge");
  const titleEl = document.getElementById("title");
  const copyrightEl = document.getElementById("copyright");
  const descEl = document.getElementById("description");
  const statusEl = document.getElementById("status");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const syncBtn = document.getElementById("syncBtn");
  const setBtn = document.getElementById("setBtn");

  todayBtn.textContent = t("todayBtn");
  todayBtn.title = t("todayTitle");
  titleEl.textContent = t("loading");
  descEl.textContent = t("fetchingInfo");
  setBtn.textContent = t("saveBtn");

  const monthNames = t("months").split(",");
  const MONTHS = monthNames.map((name, idx) => ({
    val: String(idx + 1).padStart(2, "0"),
    name: name.trim()
  }));

  let wallpapers = [];
  let currentIndex = 0;

  function getCurrentYM() {
    const now = new Date();
    return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  }

  function initSelectors(selectedYm) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const targetYear = selectedYm ? selectedYm.slice(0, 4) : String(currentYear);
    const targetMonth = selectedYm ? selectedYm.slice(4, 6) : String(now.getMonth() + 1).padStart(2, "0");

    monthSelect.innerHTML = "";
    MONTHS.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.val;
      opt.textContent = m.name;
      if (m.val === targetMonth) opt.selected = true;
      monthSelect.appendChild(opt);
    });

    yearSelect.innerHTML = "";
    for (let y = currentYear; y >= 2018; y--) {
      const opt = document.createElement("option");
      opt.value = String(y);
      opt.textContent = String(y);
      if (String(y) === targetYear) opt.selected = true;
      yearSelect.appendChild(opt);
    }
  }

  function getSelectedYm() {
    return `${yearSelect.value}${monthSelect.value}`;
  }

  function renderCurrent() {
    if (!wallpapers.length) return;

    const item = wallpapers[currentIndex];
    const displayDate = item.date === "Today" ? t("todayBtn") : item.date;

    previewEl.src = item.imageUrl;
    dateBadgeEl.textContent = t("badgeFormat", [displayDate, String(currentIndex + 1), String(wallpapers.length)]);
    titleEl.textContent = item.title;
    copyrightEl.textContent = item.copyright || "";
    copyrightEl.style.display = item.copyright ? "block" : "none";
    descEl.textContent = item.description || t("noDesc");

    prevBtn.disabled = currentIndex >= wallpapers.length - 1;
    nextBtn.disabled = currentIndex <= 0;

    setBtn.textContent = t("saveBtn");
    setBtn.disabled = false;
  }

  function loadMonthFromWeb(ym) {
    syncBtn.disabled = true;
    setBtn.disabled = true;
    monthSelect.disabled = true;
    yearSelect.disabled = true;
    todayBtn.disabled = true;
    statusEl.textContent = t("loadingArchive");

    chrome.runtime.sendMessage({ action: "syncList", ym: ym }, (response) => {
      syncBtn.disabled = false;
      monthSelect.disabled = false;
      yearSelect.disabled = false;
      todayBtn.disabled = false;

      if (response && response.success) {
        wallpapers = response.items;
        currentIndex = 0;
        statusEl.textContent = t("loadedCount", [String(wallpapers.length)]);
        renderCurrent();
      } else {
        statusEl.textContent = response?.error || t("loadError");
        setBtn.disabled = false;
      }
    });
  }

  monthSelect.addEventListener("change", () => loadMonthFromWeb(getSelectedYm()));
  yearSelect.addEventListener("change", () => loadMonthFromWeb(getSelectedYm()));

  todayBtn.addEventListener("click", () => {
    const curYm = getCurrentYM();
    if (getSelectedYm() === curYm && wallpapers.length > 0) {
      currentIndex = 0;
      chrome.storage.local.set({ currentIndex: 0 });
      statusEl.textContent = "";
      renderCurrent();
    } else {
      initSelectors(curYm);
      loadMonthFromWeb(curYm);
    }
  });

  prevBtn.addEventListener("click", () => {
    if (currentIndex < wallpapers.length - 1) {
      currentIndex++;
      chrome.storage.local.set({ currentIndex });
      statusEl.textContent = "";
      renderCurrent();
    }
  });

  nextBtn.addEventListener("click", () => {
    if (currentIndex > 0) {
      currentIndex--;
      chrome.storage.local.set({ currentIndex });
      statusEl.textContent = "";
      renderCurrent();
    }
  });

  setBtn.addEventListener("click", () => {
    const item = wallpapers[currentIndex];
    if (!item) return;

    setBtn.disabled = true;
    setBtn.textContent = t("savingBtn");
    statusEl.textContent = "";

    chrome.runtime.sendMessage({ action: "saveAndOpen", item: item }, (response) => {
      setBtn.disabled = false;
      setBtn.textContent = t("saveBtn");

      if (response && response.success) {
        statusEl.textContent = t("openedFiles");
      } else {
        statusEl.textContent = response?.error || t("saveError");
      }
    });
  });

  syncBtn.addEventListener("click", () => loadMonthFromWeb(getSelectedYm()));

  chrome.storage.local.get(["wallpapers", "currentIndex", "selectedYm"], (res) => {
    initSelectors(res.selectedYm);

    if (res.wallpapers && res.wallpapers.length > 0) {
      wallpapers = res.wallpapers;
      currentIndex = res.currentIndex || 0;
      if (currentIndex >= wallpapers.length) currentIndex = 0;
      renderCurrent();
    } else {
      loadMonthFromWeb(getSelectedYm());
    }
  });
});
