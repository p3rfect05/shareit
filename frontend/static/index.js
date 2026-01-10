import init, { get_files } from "pkg/frontend";

async function main() {
    await init(); // загружает /pkg/frontend_bg.wasm

    try {
        const items = await get_files(); // <- твоя async wasm-функция
        console.log(items);

        // например, вывести на страницу
        document.getElementById("out").textContent =
            JSON.stringify(items, null, 2);
    } catch (e) {
        console.error("show_files error:", e);
    }
}

main();
