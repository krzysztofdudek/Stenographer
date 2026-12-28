export const TYPES = {
  screen: 'page',
  composition: 'composition',
  port: 'port',
  adapters: ['adapter', 'adapter-of-time-and-chance'],
  simulatedSide: 'simulated-side',
  contract: 'contract',
  simulator: 'simulator',
  realOnly: 'real-only',
  tests: ['behaviour-test', 'contract', 'app-test', 'whole-test', 'driver'],
};

export const PLACES = {
  port: 'src/<area>/ports/<port>.ts',
  real: 'src/<area>/adapters/<port>/',
  simulated: 'sim/ports/<area>/<port>.ts',
  contract: 'test/contracts/<area>/<port>.test.ts',
};

export const SCRIPT = /\.[mc]?[jt]sx?$/;
