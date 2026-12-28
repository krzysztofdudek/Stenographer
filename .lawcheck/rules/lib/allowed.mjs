export const PURE_PACKAGES = [];

export const SCREEN_PACKAGES = [];

export const TEST_PACKAGES = ['node:test', 'node:assert', 'node:assert/strict'];

export const REAL_ONLY = {
  'shared/files': 'a cut-off write proves nothing on a made-up disk',
  'shared/settings': 'the app and the command read one config.json',
  'voices/voice-store': 'what a crash leaves shows only in files',
  'voices/sample-store': 'what a crash leaves shows only in files',
  'meetings/meeting-store': 'the app writes what the command reads',
  'meetings/copies': 'what it may delete depends on the rest of the folder, which in a world lies inside the world',
};

// Always real, and yet wrapped by a simulated side that stops a write halfway, so it has a contract.
export const WRAPPED = ['shared/files'];

export const THROWN = { fault: 'shared/domain/fault.ts' };

export const OWN_WORDS = {};

export const KNOWN_PLACES = {
  'Stenographer.app': 'the folder name of the macOS app, not a web address',
  'other.app': 'the folder name of the second copy of the app during an update',
};
