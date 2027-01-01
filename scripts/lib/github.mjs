// Tiny GitHub REST client for the guestbook workflows.
export function githubClient({ token, fetchImpl = fetch, api = 'https://api.github.com' }) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  async function request(method, path, body) {
    const res = await fetchImpl(`${api}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Aayush-Sood101-guestbook',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path.split('?')[0]} failed: HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
  }
  return {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    patch: (path, body) => request('PATCH', path, body),
  };
}
