/** Calls the app's own API. Returns null on success, otherwise a message to show. */
export async function sendRequest(
    method: string,
    path: string,
    body?: unknown,
): Promise<string | null> {
    try {
        const response = await fetch(path, {
            method,
            headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (response.ok) return null;
        const data: { error?: string } | null = await response.json().catch(() => null);
        return data?.error ?? `The server answered with status ${response.status}`;
    } catch {
        return 'The server could not be reached';
    }
}
