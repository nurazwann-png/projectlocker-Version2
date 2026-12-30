/** Tell the server someone opened a project. The server decides whether it counts. */
export function recordVisit(projectId: string, source: "link" | "community" | "profile", token?: string) {
  fetch(`/api/public/projects/${encodeURIComponent(projectId)}/view`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source, ...(token ? { token } : {}) }),
    keepalive: true,
  }).catch(() => {});
}
