/** Injectable time source, so tests are deterministic. */
export interface Clock {
  now(): number; // epoch ms
}

export const SystemClock: Clock = {
  now: () => Date.now(),
};

/** A fixed clock for tests. */
export class FixedClock implements Clock {
  constructor(private ms: number) {}
  now(): number {
    return this.ms;
  }
  set(ms: number): void {
    this.ms = ms;
  }
  advance(ms: number): void {
    this.ms += ms;
  }
}
