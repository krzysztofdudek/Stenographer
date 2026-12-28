export type Opener = {
  open(file: string): Promise<'opened' | 'not-there' | { failed: string }>;
  reveal(folder: string): Promise<'opened' | 'not-there' | { failed: string }>;
};
