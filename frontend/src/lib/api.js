const BASE_URL = "/api";

export async function apiRequest(endpoint, { method = "GET", body = null, headers = {}, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  const options = {
    method,
    credentials: "include",
    headers: { ...headers },
    signal: controller.signal,
  };

  if (body !== null && body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  try {
    const res = await fetch(`${BASE_URL}${endpoint}`, options);
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json") && !contentType.includes("+json")) {
      return { ok: false, status: res.status, message: `Request failed (${res.status}).` };
    }
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== "object") {
      return { ok: false, status: res.status, message: `Request failed (${res.status}).` };
    }
    return { ...data, status: res.status };
  } catch (err) {
    if (signal?.aborted) {
      return { ok: false, status: 0, aborted: true, message: "" };
    }
    return {
      ok: false,
      status: 0,
      message:
        err?.name === "AbortError"
          ? "The server took too long to respond. Please try again."
          : "Could not connect. Please try again.",
    };
  } finally {
    clearTimeout(timer);
  }
}
