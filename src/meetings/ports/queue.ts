// The queue of heavy jobs, where there is one. Neither call is waited for, and neither can fail.
export type Queue = {
  out(id: string, minutes: number): void;
  in(id: string): void;
};
