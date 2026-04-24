import init, { list_files, post_file } from "./pkg/frontend.js";

const listEl = document.getElementById("list");
const selectAllEl = document.getElementById("select-all");
const totalCountEl = document.getElementById("total-count");
const totalSizeEl = document.getElementById("total-size");
const selectedCountEl = document.getElementById("selected-count");
const selectedSizeEl = document.getElementById("selected-size");
const downloadSelectedBtn = document.getElementById("download-selected");
const showQrBtn = document.getElementById("show-qr");
const selectedQrCollapseEl = document.getElementById("selected-qr");
const selectedQrTargetEl = selectedQrCollapseEl?.querySelector(".qr-target");
const emptyEl = document.getElementById("empty");
const inputEl = document.getElementById("file-input");
const uploadBtn = document.getElementById("upload-btn");
const selectedListEl = document.getElementById("selected-list");
const uploadStatusEl = document.getElementById("upload-status");
const qrOriginInputEl = document.getElementById("qr-origin");
const qrOriginHelpEl = document.getElementById("qr-origin-help");
let isLoading = false;
let selectedFiles = [];
let selectedNames = new Set();
let currentItems = [];
const QR_ORIGIN_STORAGE_KEY = "shareit.qrOrigin";

function isLoopbackHost(hostname) {
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function normalizeOrigin(value) {
    const trimmed = (value || "").trim().replace(/\/+$/, "");
    if (!trimmed) return "";

    const rawUrl = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `${window.location.protocol}//${trimmed}`;

    try {
        const origin = new URL(rawUrl).origin;
        return origin === "null" ? "" : origin;
    } catch {
        return "";
    }
}

function getQrOrigin() {
    return normalizeOrigin(qrOriginInputEl?.value) || window.location.origin;
}

function initQrOriginInput() {
    if (!qrOriginInputEl) return;

    const savedOrigin = localStorage.getItem(QR_ORIGIN_STORAGE_KEY);
    qrOriginInputEl.value = savedOrigin || window.location.origin;
    updateQrOriginHelp();

    qrOriginInputEl.addEventListener("change", () => {
        const origin = getQrOrigin();
        qrOriginInputEl.value = origin;
        localStorage.setItem(QR_ORIGIN_STORAGE_KEY, origin);
        updateQrOriginHelp();
    });
}

function updateQrOriginHelp() {
    if (!qrOriginHelpEl) return;

    const origin = getQrOrigin();
    let hostname = "";
    try {
        hostname = new URL(origin).hostname;
    } catch {
        qrOriginHelpEl.textContent = "Use an address that other devices can open.";
        return;
    }

    if (isLoopbackHost(hostname)) {
        qrOriginHelpEl.textContent = "For phone QR codes, replace localhost with this computer's LAN address, for example http://alexander.local:<port>.";
    } else {
        qrOriginHelpEl.textContent = "QR codes will use this address.";
    }
}

function buildPublicUrl(path) {
    return new URL(path, `${getQrOrigin()}/`).toString();
}

function buildLocalUrl(path) {
    return new URL(path, window.location.origin).toString();
}

async function fetchDownloadToken(fileNames) {
    const response = await fetch("/get_download_token", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(fileNames),
    });

    if (!response.ok) {
        throw new Error(`Token request failed: ${response.status}`);
    }

    const token = (await response.text()).trim();
    if (!token) {
        throw new Error("Empty token received");
    }
    return token;
}

async function getTokenDownloadUrl(fileNames, { publicUrl = true } = {}) {
    const token = await fetchDownloadToken(fileNames);
    const path = `/file/files/${encodeURIComponent(token)}`;
    return publicUrl ? buildPublicUrl(path) : buildLocalUrl(path);
}

function renderQr(targetEl, url) {
    if (!targetEl || !window.QRCode) return;
    targetEl.innerHTML = "";
    try {
        new QRCode(targetEl, {
            text: url,
            width: 160,
            height: 160,
        });
    } catch (err) {
        targetEl.textContent = "QR code too large.";
        console.error("qr error:", err);
    }
}

function showSelectionQr(url) {
    renderQr(selectedQrTargetEl, url);
    if (selectedQrCollapseEl) {
        if (window.bootstrap?.Collapse) {
            const instance = window.bootstrap.Collapse.getOrCreateInstance(selectedQrCollapseEl, { toggle: false });
            instance.show();
        } else {
            selectedQrCollapseEl.classList.add("show");
        }
    }
}

async function downloadFiles(fileNames) {
    const url = await getTokenDownloadUrl(fileNames, { publicUrl: false });
    window.location.assign(url);
}

function formatSize(bytes) {
    if (!Number.isFinite(bytes)) return "-";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let size = bytes;
    let i = 0;
    while (size >= 1024 && i < units.length - 1) {
        size /= 1024;
        i += 1;
    }
    return `${size.toFixed(size >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function render(items) {
    const openNames = new Set(
        Array.from(document.querySelectorAll(".collapse.show"))
            .map((el) => el.closest("[data-file-name]")?.dataset.fileName)
            .filter(Boolean)
    );

    listEl.innerHTML = "";

    if (!Array.isArray(items) || items.length === 0) {
        emptyEl.classList.remove("d-none");
        currentItems = [];
        selectedNames = new Set();
        totalCountEl.textContent = "0";
        totalSizeEl.textContent = "-";
        updateSelectionSummary([]);
        return;
    }

    emptyEl.classList.add("d-none");
    currentItems = items;
    const validNames = new Set(items.map((item) => item.file_name || "unnamed"));
    selectedNames = new Set(Array.from(selectedNames).filter((name) => validNames.has(name)));

    const totalSize = items.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    const totalSizeLabel = formatSize(totalSize);
    totalCountEl.textContent = items.length;
    totalSizeEl.textContent = `~${totalSizeLabel}`;

    items.forEach((item, idx) => {
        const name = item.file_name || "unnamed";
        const size = formatSize(item.size);
        const modified = item.modified_at || "-";
        const collapseId = `qr-${idx}`;

        const wrapper = document.createElement("div");
        wrapper.className = "file-item bg-white shadow-sm";
        wrapper.dataset.fileName = name;
        wrapper.innerHTML = `
            <div class="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between p-3 gap-3">
                <div class="d-flex align-items-start gap-3">
                    <input class="form-check-input mt-1 file-check" type="checkbox" data-file-name="${name}">
                    <div class="d-flex flex-column gap-1">
                        <div class="file-name">${name}</div>
                        <div class="file-meta">Size: ${size} &middot; Added: ${modified}</div>
                    </div>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <button class="btn btn-outline-primary btn-sm file-download" type="button">Download</button>
                    <button class="btn btn-outline-secondary btn-sm file-qr" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}" aria-expanded="false" aria-controls="${collapseId}">
                        QR code
                    </button>
                </div>
            </div>
            <div id="${collapseId}" class="collapse border-top">
                <div class="qr-box d-flex flex-column align-items-center gap-2">
                    <div class="qr-target"></div>
                </div>
            </div>
        `;

        listEl.appendChild(wrapper);

        const downloadBtn = wrapper.querySelector(".file-download");
        if (downloadBtn) {
            downloadBtn.addEventListener("click", async () => {
                downloadBtn.disabled = true;
                try {
                    await downloadFiles([name]);
                } catch (err) {
                    console.error("download error:", err);
                } finally {
                    downloadBtn.disabled = false;
                }
            });
        }

        const checkbox = wrapper.querySelector(".file-check");
        if (checkbox) {
            checkbox.checked = selectedNames.has(name);
            checkbox.addEventListener("change", () => {
                if (checkbox.checked) {
                    selectedNames.add(name);
                } else {
                    selectedNames.delete(name);
                }
                updateSelectionSummary(currentItems);
            });
        }

        const qrTarget = wrapper.querySelector(".qr-target");
        const qrBtn = wrapper.querySelector(".file-qr");
        if (qrTarget && qrBtn) {
            qrBtn.addEventListener("click", async () => {
                qrTarget.textContent = "Generating...";
                try {
                    const url = await getTokenDownloadUrl([name]);
                    renderQr(qrTarget, url);
                } catch (err) {
                    console.error("qr token error:", err);
                    qrTarget.textContent = "Failed to generate QR.";
                }
            });
        }

        if (openNames.has(name)) {
            const collapseEl = wrapper.querySelector(`#${collapseId}`);
            if (collapseEl && window.bootstrap?.Collapse) {
                const instance = window.bootstrap.Collapse.getOrCreateInstance(collapseEl, { toggle: false });
                instance.show();
            }
        }
    });

    updateSelectionSummary(items);
}

function getSelectedItems(items) {
    if (!Array.isArray(items)) return [];
    return items.filter((item) => selectedNames.has(item.file_name || "unnamed"));
}

function updateSelectionSummary(items) {
    const selected = getSelectedItems(items);
    const selectedCount = selected.length;
    const selectedSize = selected.reduce((sum, item) => sum + (Number(item.size) || 0), 0);

    selectedCountEl.textContent = selectedCount;
    selectedSizeEl.textContent = selectedCount > 0 ? `~${formatSize(selectedSize)}` : "-";

    if (items.length > 0) {
        selectAllEl.checked = selectedCount === items.length;
        selectAllEl.indeterminate = selectedCount > 0 && selectedCount < items.length;
    } else {
        selectAllEl.checked = false;
        selectAllEl.indeterminate = false;
    }

    const hasSelection = selectedCount > 0;
    downloadSelectedBtn.disabled = !hasSelection;
    showQrBtn.disabled = !hasSelection;
    downloadSelectedBtn.textContent = selectedCount > 0 ? `Download (${selectedCount})` : "Download";
}

function renderSelected(files) {
    selectedListEl.innerHTML = "";
    if (!files || files.length === 0) {
        selectedListEl.innerHTML = '<div class="text-muted small">No files selected.</div>';
        return;
    }

    const list = document.createElement("div");
    list.className = "list-group";

    files.forEach((file) => {
        const row = document.createElement("div");
        row.className = "list-group-item d-flex align-items-center justify-content-between gap-3";
        row.innerHTML = `
            <div class="d-flex align-items-center gap-2">
                <span class="badge text-bg-light border">FILE</span>
                <div class="text-truncate">${file.name}</div>
            </div>
            <div class="text-muted small">${formatSize(file.size)}</div>
        `;
        list.appendChild(row);
    });

    selectedListEl.appendChild(list);
}

async function loadFiles() {
    if (isLoading) return;
    isLoading = true;
    try {
        const items = await list_files();
        render(items);
    } catch (e) {
        console.error("show_files error:", e);
        emptyEl.classList.remove("d-none");
        emptyEl.textContent = "Failed to load files.";
    } finally {
        isLoading = false;
    }
}

async function main() {
    await init();
    initQrOriginInput();
    renderSelected(selectedFiles);
    await loadFiles();

    selectAllEl.addEventListener("change", () => {
        if (!Array.isArray(currentItems)) return;
        if (selectAllEl.checked) {
            selectedNames = new Set(currentItems.map((item) => item.file_name || "unnamed"));
        } else {
            selectedNames = new Set();
        }
        listEl.querySelectorAll(".file-check").forEach((checkbox) => {
            checkbox.checked = selectAllEl.checked;
        });
        updateSelectionSummary(currentItems);
    });

    downloadSelectedBtn.addEventListener("click", async () => {
        const selected = getSelectedItems(currentItems);
        if (selected.length === 0) return;

        const originalLabel = downloadSelectedBtn.textContent;
        downloadSelectedBtn.disabled = true;
        showQrBtn.disabled = true;
        downloadSelectedBtn.textContent = "Downloading...";

        try {
            const fileNames = selected.map((item) => item.file_name || "unnamed");
            await downloadFiles(fileNames);
        } catch (err) {
            console.error("download error:", err);
        } finally {
            downloadSelectedBtn.textContent = originalLabel;
            const hasSelection = getSelectedItems(currentItems).length > 0;
            downloadSelectedBtn.disabled = !hasSelection;
            showQrBtn.disabled = !hasSelection;
        }
    });

    showQrBtn.addEventListener("click", async () => {
        const selected = getSelectedItems(currentItems);
        if (selected.length === 0) return;

        const originalLabel = showQrBtn.textContent;
        downloadSelectedBtn.disabled = true;
        showQrBtn.disabled = true;
        showQrBtn.textContent = "Generating...";

        try {
            const fileNames = selected.map((item) => item.file_name || "unnamed");
            const url = await getTokenDownloadUrl(fileNames);
            showSelectionQr(url);
        } catch (err) {
            console.error("download token error:", err);
            if (selectedQrTargetEl) {
                selectedQrTargetEl.textContent = "Failed to generate QR.";
            }
        } finally {
            showQrBtn.textContent = originalLabel;
            const hasSelection = getSelectedItems(currentItems).length > 0;
            downloadSelectedBtn.disabled = !hasSelection;
            showQrBtn.disabled = !hasSelection;
        }
    });

    inputEl.addEventListener("change", () => {
        const files = Array.from(inputEl.files || []);
        const existing = new Set(
            selectedFiles.map((file) => `${file.name}|${file.size}|${file.lastModified}`)
        );
        files.forEach((file) => {
            const key = `${file.name}|${file.size}|${file.lastModified}`;
            if (!existing.has(key)) {
                selectedFiles.push(file);
                existing.add(key);
            }
        });
        renderSelected(selectedFiles);
        inputEl.value = "";
    });

    uploadBtn.addEventListener("click", async () => {
        if (!selectedFiles || selectedFiles.length === 0) {
            uploadStatusEl.textContent = "Please select at least one file.";
            return;
        }

        uploadBtn.disabled = true;
        uploadStatusEl.textContent = `Uploading ${selectedFiles.length} file(s)...`;

        try {
            for (const file of selectedFiles) {
                await post_file(file);
            }
            uploadStatusEl.textContent = "Upload complete.";
            selectedFiles = [];
            renderSelected(selectedFiles);
            await loadFiles();
        } catch (e) {
            console.error("upload error:", e);
            uploadStatusEl.textContent = "Upload failed.";
        } finally {
            uploadBtn.disabled = false;
        }
    });

}

main();
