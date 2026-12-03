import { api } from "./api.js";

const status = document.querySelector("#panel-status");
const button = document.querySelector("#logout");
button.addEventListener("click", async () => {
    button.disabled = true;
    try {
        await api("/api/auth/logout", { method: "POST" });
        location.replace("/login");
    } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
    }
});
