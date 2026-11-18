import { SESSION_ERROR } from "./api-response";

export function APIErrorMessage({ message, className = "note-draft-error" }: { message: string; className?: string }) {
  return <div className={className} role="alert"><p>{message}</p>{message === SESSION_ERROR && <a className="session-reconnect" href="/signin-with-chatgpt?returnTo=%2F" target="_blank" rel="noopener noreferrer">Reconectar sesión ↗</a>}</div>;
}
