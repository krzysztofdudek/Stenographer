export type LocalTime = { year: number; month: number; day: number; hour: number; minute: number; second: number };

export type Clock = {
  /** ISO 8601 in UTC, with milliseconds. */
  now(): string;
  /** The moment as it reads in the zone of this computer. */
  local(moment: string): LocalTime;
  fromLocal(time: LocalTime): string;
  wait(milliseconds: number): Promise<void>;
};
