export const isUnnamed = (speaker: string) => /^Speaker \d+$/.test(speaker);

export const isAreaName = (name: string) => name !== '' && !name.startsWith('.') && !/[/:]/.test(name);

export const isPersonName = (name: string) => name.trim() !== '' && !name.trim().startsWith('?') && !isUnnamed(name.trim());
