import init, { get_files } from "pkg/frontend";

const listEl = document.getElementById("list");
const emptyEl = document.getElementById("empty");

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
    listEl.innerHTML = "";

    if (!Array.isArray(items) || items.length === 0) {
        emptyEl.classList.remove("d-none");
        return;
    }

    emptyEl.classList.add("d-none");

    items.forEach((item, idx) => {
        const name = item.file_name || "unnamed";
        const size = formatSize(item.size);
        const modified = item.modified_at || "-";
        const url = `/file/${encodeURIComponent(name)}`;
        const collapseId = `qr-${idx}`;

        const wrapper = document.createElement("div");
        wrapper.className = "file-item bg-white shadow-sm";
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
                    <div class="small text-muted text-break">${url}</div>
                </div>
            </div>
        `;

        listEl.appendChild(wrapper);

        const qrTarget = wrapper.querySelector(".qr-target");
        if (window.QRCode && qrTarget) {
            new QRCode(qrTarget, {
                text: window.location.origin + url,
                width: 160,
                height: 160,
            });
        }
    });
}

async function main() {
    await init();

    try {
        const items = await get_files();
        render(items);
    } catch (e) {
        console.error("show_files error:", e);
        emptyEl.classList.remove("d-none");
        emptyEl.textContent = "Failed to load files.";
    }
}

main();
