import { api } from "./api.js";

const form = document.querySelector("[data-auth]");
const status = form.querySelector(".status");
const button = form.querySelector("button");
const mode = form.dataset.auth;
if (mode === "login" && new URLSearchParams(location.search).has("registrado")) {
    status.textContent = "Tu cuenta está lista. Ya puedes iniciar sesión.";
    status.dataset.kind = "success";
}
form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = "";
    try {
        await api("/api/auth/" + mode, {
            method: "POST",
            data: Object.fromEntries(new FormData(form))
        });
        location.replace(mode === "login" ? "/panel" : "/login?registrado=1");
    } catch (error) {
        status.textContent = error.message;
        status.dataset.kind = "error";
    } finally {
        button.disabled = false;
    }
});
