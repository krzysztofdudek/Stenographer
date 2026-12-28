export const fault = (what: string) => Object.assign(new Error(what), { name: 'Fault' });
