// Audience measurement, browser side: tells the server which position was reached, and nothing else.
// No cookie, no browser storage, no identifier: the server only adds 1 to anonymous counters (server/stats.ts).

/** A position was reached; `entry` for the first one after the page loaded (counted as a visit). */
export function countView(node: string, entry: boolean): void {
  void fetch('/api/stats/hits', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ node, entry }),
    keepalive: true,
  }).catch(() => {
    // Statistics never get in the way of the visit.
  });
}
