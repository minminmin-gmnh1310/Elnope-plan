export function createId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${raw}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export interface DebouncedRunner<TArgs extends unknown[]> {
  schedule: (...args: TArgs) => void;
  flush: () => Promise<void>;
  cancel: () => void;
  hasPending: () => boolean;
}

export function createDebouncedAsync<TArgs extends unknown[]>(
  fn: (...args: TArgs) => Promise<void>,
  delayMs: number
): DebouncedRunner<TArgs> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latestArgs: TArgs | null = null;
  let inFlight: Promise<void> | null = null;

  const execute = async () => {
    while (inFlight) await inFlight;
    if (!latestArgs) return;
    const argsToRun = latestArgs;
    latestArgs = null;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const p = fn(...argsToRun).finally(() => {
      if (inFlight === p) {
        inFlight = null;
      }
    });
    inFlight = p;
    await p;
  };

  return {
    schedule: (...args: TArgs) => {
      latestArgs = args;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void execute();
      }, delayMs);
    },
    flush: async () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      while (inFlight || latestArgs) await execute();
    },
    cancel: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      latestArgs = null;
    },
    hasPending: () => latestArgs !== null || inFlight !== null,
  };
}
