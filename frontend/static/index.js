import init, { get_files, post_file } from "./pkg/frontend.js";

const listEl = document.getElementById("list");
const downloadAllEl = document.getElementById("download-all");
const emptyEl = document.getElementById("empty");
const inputEl = document.getElementById("file-input");
const uploadBtn = document.getElementById("upload-btn");
const selectedListEl = document.getElementById("selected-list");
const uploadStatusEl = document.getElementById("upload-status");
let isLoading = false;
let selectedFiles = [];
const DOWNLOAD_HOST = "alexander.local";

function buildDownloadUrl(path) {
    const base = new URL(window.location.href);
    base.hostname = DOWNLOAD_HOST;
    base.pathname = path;
    base.search = "";
    base.hash = "";
    return base.toString();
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
    downloadAllEl.innerHTML = "";

    if (!Array.isArray(items) || items.length === 0) {
        emptyEl.classList.remove("d-none");
        return;
    }

    emptyEl.classList.add("d-none");

    const allWrapper = document.createElement("div");
    const allName = `Download all files (${items.length})`;
    const allPath = "/file/files";
    const allUrl = buildDownloadUrl(allPath);
    const allCollapseId = "qr-all-files";
    const totalSize = items.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    const totalSizeLabel = formatSize(totalSize);
    allWrapper.className = "file-item bg-white shadow-sm";
    allWrapper.dataset.fileName = "__all__";
    allWrapper.innerHTML = `
        <div class="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between p-3 gap-3">
            <div class="d-flex flex-column gap-1">
                <a class="file-name text-decoration-none" href="${allUrl}" download>${allName}</a>
                <div class="file-meta">Size: ~${totalSizeLabel} &middot; Zip archive of the shared folder.</div>
            </div>
            <button class="btn btn-outline-secondary btn-sm" type="button" data-bs-toggle="collapse" data-bs-target="#${allCollapseId}" aria-expanded="false" aria-controls="${allCollapseId}">
                QR code
            </button>
        </div>
        <div id="${allCollapseId}" class="collapse border-top">
            <div class="qr-box d-flex flex-column align-items-center gap-2">
                <div class="qr-target"></div>
            </div>
        </div>
    `;

    downloadAllEl.appendChild(allWrapper);

    const allQrTarget = allWrapper.querySelector(".qr-target");
    if (window.QRCode && allQrTarget) {
        new QRCode(allQrTarget, {
            text: allUrl,
            width: 160,
            height: 160,
        });
    }

    if (openNames.has("__all__")) {
        const collapseEl = allWrapper.querySelector(`#${allCollapseId}`);
        if (collapseEl && window.bootstrap?.Collapse) {
            const instance = window.bootstrap.Collapse.getOrCreateInstance(collapseEl, { toggle: false });
            instance.show();
        }
    }

    items.forEach((item, idx) => {
        const name = item.file_name || "unnamed";
        const size = formatSize(item.size);
        const modified = item.modified_at || "-";
        const path = `/file/${encodeURIComponent(name)}`;
        const url = buildDownloadUrl(path);
        const collapseId = `qr-${idx}`;

        const wrapper = document.createElement("div");
        wrapper.className = "file-item bg-white shadow-sm";
        wrapper.dataset.fileName = name;
        wrapper.innerHTML = `
            <div class="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between p-3 gap-3">
                <div class="d-flex flex-column gap-1">
                    <a class="file-name text-decoration-none" href="${url}" download>${name}</a>
                    <div class="file-meta">Size: ${size} &middot; Added: ${modified}</div>
                </div>
                <button class="btn btn-outline-secondary btn-sm" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}" aria-expanded="false" aria-controls="${collapseId}">
                    QR code
                </button>
            </div>
            <div id="${collapseId}" class="collapse border-top">
                <div class="qr-box d-flex flex-column align-items-center gap-2">
                    <div class="qr-target"></div>
                </div>
            </div>
        `;

        listEl.appendChild(wrapper);

        const qrTarget = wrapper.querySelector(".qr-target");
        if (window.QRCode && qrTarget) {
            new QRCode(qrTarget, {
                text: url,
                width: 160,
                height: 160,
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
        const items = await get_files();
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
    renderSelected(selectedFiles);
    await loadFiles();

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
