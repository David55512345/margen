export const SESSION_ERROR = "No se pudo confirmar tu sesión de Margen. Reconéctala en otra pestaña y vuelve aquí para reintentar; tu texto sigue abierto.";
export const CONNECTION_ERROR = "No se pudo conectar con Margen. Revisa tu conexión y vuelve a intentarlo; tu texto sigue abierto.";

export function jsonAPIOptions(init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set("Accept", "application/json");
  // Do not follow a session redirect with a write or turn a sign-in page into
  // a successful JSON response. Reconnection always requires a user action.
  return { ...init, headers, credentials: "same-origin", redirect: "manual" };
}

function failure(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function normalizeAPIResponse(response: Response): Promise<Response> {
  if (response.type === "opaqueredirect" || response.status === 0 || (response.status >= 300 && response.status < 400)
    || response.status === 401 || (response.redirected && /\/(signin-with-chatgpt|callback|login|auth)(\/|\?|$)/i.test(response.url))) {
    return failure(SESSION_ERROR, 401);
  }
  if (response.status === 204) return response;
  try {
    const payload: unknown = await response.clone().json();
    if (payload && typeof payload === "object" && !Array.isArray(payload)) return response;
  } catch { /* Gateways and sign-in may return HTML, an empty body or broken JSON. */ }
  const status = response.status >= 400 ? response.status : 502;
  const message = status === 403
    ? "Tu cuenta no tiene acceso a esta operación. Comprueba que abriste Margen con la cuenta correcta; tu texto sigue abierto."
    : status === 429
      ? "Hay demasiadas solicitudes. Espera un momento antes de reintentar; tu texto sigue abierto."
      : "Margen no recibió una respuesta válida del servidor. Vuelve a intentarlo en un momento; tu texto sigue abierto.";
  return failure(message, status);
}
