export async function api(path, { method = "GET", data } = {}) {
    const response = await fetch(path, {
        method,
        headers: data === undefined ? { "X-CiclistApp": "1" } : {
            "X-CiclistApp": "1",
            "Content-Type": "application/json"
        },
        body: data === undefined ? undefined : JSON.stringify(data)
    });
    if (response.status === 204) return;
    const result = await response.json();
    if (!response.ok) {
        const error = new Error(result.error || "No se pudo completar la solicitud.");
        error.status = response.status;
        throw error;
    }
    return result;
}
