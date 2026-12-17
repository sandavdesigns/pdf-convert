function responseFilename(response, fallback) {
  const disposition = response.headers.get("Content-Disposition") || "";
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = disposition.match(/filename="?([^";]+)"?/i);
  return encoded ? decodeURIComponent(encoded[1]) : (plain ? plain[1] : fallback);
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function escapeHtml(value) {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML;
}

function moveItem(items, from, to) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return;
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item);
}

const mergeForm = document.querySelector("[data-merge-form]");
if (mergeForm) {
  const input = mergeForm.querySelector('input[type="file"]');
  const list = mergeForm.querySelector("[data-merge-list]");
  const hint = mergeForm.querySelector("[data-merge-hint]");
  const submit = mergeForm.querySelector('button[type="submit"]');
  const error = mergeForm.querySelector(".form-message");
  let orderedFiles = [];

  const renderMergeFiles = () => {
    mergeForm._orderedFiles = orderedFiles;
    list.hidden = orderedFiles.length === 0;
    hint.hidden = orderedFiles.length < 2;
    submit.disabled = orderedFiles.length < 2;
    list.innerHTML = orderedFiles.map((file, index) => `
      <div class="sortable-row" draggable="true" data-index="${index}">
        <span class="drag-handle" aria-hidden="true">⋮⋮</span>
        <span class="sort-position">${index + 1}</span>
        <span class="sortable-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span>
        <span class="sort-actions">
          <button type="button" class="icon-button" data-action="up" ${index === 0 ? "disabled" : ""} aria-label="${escapeHtml(file.name)} nach oben verschieben">↑</button>
          <button type="button" class="icon-button" data-action="down" ${index === orderedFiles.length - 1 ? "disabled" : ""} aria-label="${escapeHtml(file.name)} nach unten verschieben">↓</button>
        </span>
      </div>
    `).join("");
  };

  input.addEventListener("change", () => {
    orderedFiles = Array.from(input.files);
    error.hidden = true;
    renderMergeFiles();
  });

  list.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const row = button.closest("[data-index]");
    const index = Number.parseInt(row.dataset.index, 10);
    moveItem(orderedFiles, index, button.dataset.action === "up" ? index - 1 : index + 1);
    renderMergeFiles();
  });

  list.addEventListener("dragstart", (event) => {
    const row = event.target.closest("[data-index]");
    if (!row) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", row.dataset.index);
    row.classList.add("dragging");
  });
  list.addEventListener("dragend", (event) => event.target.closest("[data-index]")?.classList.remove("dragging"));
  list.addEventListener("dragover", (event) => event.preventDefault());
  list.addEventListener("drop", (event) => {
    event.preventDefault();
    const target = event.target.closest("[data-index]");
    if (!target) return;
    const from = Number.parseInt(event.dataTransfer.getData("text/plain"), 10);
    const to = Number.parseInt(target.dataset.index, 10);
    moveItem(orderedFiles, from, to);
    renderMergeFiles();
  });
  renderMergeFiles();
}

const pageEditor = document.querySelector("[data-page-editor]");
if (pageEditor) {
  const input = pageEditor.querySelector('input[type="file"]');
  const grid = pageEditor.querySelector("[data-page-grid]");
  const hint = pageEditor.querySelector("[data-page-hint]");
  const orderInput = pageEditor.querySelector("[data-page-order]");
  const status = pageEditor.querySelector("[data-page-status]");
  const error = pageEditor.querySelector(".form-message");
  const submit = pageEditor.querySelector('button[type="submit"]');
  let pages = [];
  let activeRequest = null;

  const renderPages = () => {
    orderInput.value = JSON.stringify(pages);
    grid.hidden = pages.length === 0;
    hint.hidden = pages.length === 0;
    submit.disabled = pages.length === 0;
    grid.innerHTML = pages.map((page, index) => `
      <article class="page-card" draggable="true" data-index="${index}">
        <span class="page-card-position">Position ${index + 1}</span>
        <strong>Seite ${page}</strong>
        <span class="page-card-actions">
          <button type="button" class="icon-button" data-action="left" ${index === 0 ? "disabled" : ""} aria-label="Seite ${page} nach links verschieben">←</button>
          <button type="button" class="icon-button" data-action="right" ${index === pages.length - 1 ? "disabled" : ""} aria-label="Seite ${page} nach rechts verschieben">→</button>
          <button type="button" class="icon-button danger-icon" data-action="delete" ${pages.length === 1 ? "disabled" : ""} aria-label="Seite ${page} löschen">×</button>
        </span>
      </article>
    `).join("");
  };

  const loadPages = async () => {
    activeRequest?.abort();
    pages = [];
    renderPages();
    error.hidden = true;
    if (!input.files.length) return;

    const requestController = new AbortController();
    activeRequest = requestController;
    status.hidden = false;
    const payload = new FormData();
    payload.append("pdf", input.files[0], input.files[0].name);
    try {
      const response = await fetch(pageEditor.dataset.infoUrl, {
        method: "POST",
        body: payload,
        signal: requestController.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Die PDF konnte nicht eingelesen werden.");
      pages = Array.from({ length: result.page_count }, (_, index) => index + 1);
      renderPages();
    } catch (exception) {
      if (exception.name !== "AbortError") {
        error.textContent = exception.message;
        error.hidden = false;
      }
    } finally {
      if (activeRequest === requestController) status.hidden = true;
    }
  };

  input.addEventListener("change", loadPages);
  grid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const card = button.closest("[data-index]");
    const index = Number.parseInt(card.dataset.index, 10);
    if (button.dataset.action === "delete") pages.splice(index, 1);
    if (button.dataset.action === "left") moveItem(pages, index, index - 1);
    if (button.dataset.action === "right") moveItem(pages, index, index + 1);
    renderPages();
  });
  grid.addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-index]");
    if (!card) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", card.dataset.index);
    card.classList.add("dragging");
  });
  grid.addEventListener("dragend", (event) => event.target.closest("[data-index]")?.classList.remove("dragging"));
  grid.addEventListener("dragover", (event) => event.preventDefault());
  grid.addEventListener("drop", (event) => {
    event.preventDefault();
    const target = event.target.closest("[data-index]");
    if (!target) return;
    const from = Number.parseInt(event.dataTransfer.getData("text/plain"), 10);
    const to = Number.parseInt(target.dataset.index, 10);
    moveItem(pages, from, to);
    renderPages();
  });
}

document.querySelectorAll(".download-form").forEach((form) => {
  const error = form.querySelector(".form-message");
  const progress = form.querySelector(".form-progress");
  const submit = form.querySelector('button[type="submit"]');
  const fileInput = form.querySelector('input[type="file"]');
  const dropzone = form.querySelector(".dropzone");

  fileInput.addEventListener("change", () => {
    const label = dropzone.querySelector("strong");
    if (fileInput.files.length) label.textContent = fileInput.files[0].name;
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.add("dragging");
    });
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragging"));
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("dragging");
    if (event.dataTransfer.files.length) {
      fileInput.files = event.dataTransfer.files;
      fileInput.dispatchEvent(new Event("change"));
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    progress.hidden = false;
    submit.disabled = true;
    try {
      const payload = new FormData(form);
      if (form._orderedFiles) {
        payload.delete("pdfs");
        form._orderedFiles.forEach((file) => payload.append("pdfs", file, file.name));
      }
      const response = await fetch(form.action, { method: "POST", body: payload });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || "Die PDF konnte nicht verarbeitet werden.");
      }
      const blob = await response.blob();
      saveBlob(blob, responseFilename(response, "ergebnis.pdf"));
      const message = document.createElement("div");
      message.className = "message success transient-success";
      message.textContent = form.dataset.success;
      form.insertBefore(message, progress);
      window.setTimeout(() => message.remove(), 8000);
    } catch (exception) {
      error.textContent = exception.message;
      error.hidden = false;
    } finally {
      progress.hidden = true;
      submit.disabled = false;
    }
  });
});

document.querySelectorAll("[data-mode-select]").forEach((select) => {
  const intervalField = select.closest("form").querySelector(".interval-field");
  const intervalInput = intervalField.querySelector("input");
  const updateInterval = () => {
    const visible = select.value === "interval";
    intervalField.hidden = !visible;
    intervalInput.disabled = !visible;
  };
  select.addEventListener("change", updateInterval);
  updateInterval();
});
