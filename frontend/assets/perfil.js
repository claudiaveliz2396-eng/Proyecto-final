import { api } from "./api.js";

const status = document.querySelector("#perfil-status");

for (const form of document.querySelectorAll(".perfil-form")) {
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = event.submitter || form.querySelector("button[type='submit']");
        if (button.disabled) return;
        const data = Object.fromEntries(new FormData(form));
        if ("plan_id" in data) data.plan_id = Number(data.plan_id);

        button.disabled = true;
        status.textContent = "";
        try {
            await api(form.action, { method: form.dataset.method, data });
            location.replace(form.dataset.after);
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
