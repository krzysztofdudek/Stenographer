export type Ids = {
  next(): string;
  /** A whole number from 0 up to, and without, `count`. */
  below(count: number): number;
};
