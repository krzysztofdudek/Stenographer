import type { Notice } from '../../../src/meetings/ports/notice.ts';

export function simulatedNotice() {
  const shown: string[] = [];
  let off = false;
  const port: Notice = {
    async show(text) {
      if (off) return 'not-shown';
      shown.push(text);
      return 'shown';
    },
  };
  return { ...port, shown, turnedOff(value: boolean) { off = value; } };
}
