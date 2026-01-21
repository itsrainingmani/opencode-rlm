export const withRetry = async <T>(
  task: () => Promise<T>,
  options: {
    retries: number;
    delayMs: number;
    backoffFactor: number;
    onRetry?: (error: Error, attempt: number) => void;
  },
): Promise<T> => {
  let attempt = 0;
  let delay = options.delayMs;

  while (true) {
    try {
      return await task();
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      if (attempt >= options.retries) {
        throw err;
      }

      options.onRetry?.(err, attempt + 1);
      await sleep(delay);
      delay *= options.backoffFactor;
      attempt += 1;
    }
  }
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
