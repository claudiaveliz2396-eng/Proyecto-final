import { api } from "./api.js";

const status = document.querySelector("#admin-status");

for (const button of document.querySelectorAll("[data-otorgar]")) {
    button.addEventListener("click", async () => {
        if (!window.confirm(`¿Dar permisos de administrador a @${button.dataset.alias}?`)) return;

        button.disabled = true;
        status.textContent = "";
        try {
            await api(button.dataset.otorgar, { method: "POST" });
            location.replace("?guardado=rol");
        } catch (error) {
            if (error.status === 401) {
                location.replace("/login");
                return;
            }
            delete status.dataset.kind;
            status.textContent = error.message;
            status.scrollIntoView({ block: "nearest" });
            button.disabled = false;
        }
    });
}
