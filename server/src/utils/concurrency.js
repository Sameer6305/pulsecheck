/**
 * Runs `worker` over `items` with at most `limit` running at once.
 * One failing item is reported through `onError` and does not stop the others.
 */
async function runWithConcurrency(items, limit, worker, onError = () => {}) {
  const queue = [...items];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      try {
        await worker(item);
      } catch (err) {
        onError(err, item);
      }
    }
  });
  await Promise.all(runners);
}

module.exports = { runWithConcurrency };
