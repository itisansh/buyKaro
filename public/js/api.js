const BASE_URL = "/api";

// Every call includes credentials so the session cookie is sent automatically.
async function apiRequest(endpoint, method = "GET", body = null) {
  const options = {
    method,
    credentials: "include",
    headers: {},
  };

  if (body) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  options.signal = controller.signal;
  try {
    const res = await fetch(`${BASE_URL}${endpoint}`, options);
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json") && !contentType.includes("+json")) {
      return {
        ok: false,
        status: res.status,
        message: `Request failed (${res.status}).`,
      };
    }

    let data;
    try {
      data = await res.json();
    } catch {
      return {
        ok: false,
        status: res.status,
        message: `Request failed (${res.status}).`,
      };
    }

    return { ...data, status: res.status };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err?.name === "AbortError"
        ? "The server took too long to respond. Please try again."
        : "Could not connect. Please try again.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export { apiRequest };
