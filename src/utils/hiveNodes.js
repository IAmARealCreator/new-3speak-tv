// The Hive node list and the node chosen in Settings.
//
// This module deliberately has NO imports. It is the only place the app reads
// these values from, and keeping it a leaf of the module graph is what makes
// that safe: utils/hiveNode.js is pulled into its own shared chunk (nearly every
// page imports it) while utils/config.js ends up in the entry chunk, so when
// hiveNode imported these values from config.js the two chunks formed a cycle
// and hiveNode evaluated first — reading `undefined.filter(...)` and leaving the
// app with an empty #root. Imported from here instead, this module is evaluated
// before both of them and the values are always ready.
//
// config.js re-exports all three so existing importers keep working.

const DEFAULT_HIVE_PRIMARY = 'https://api.hive.blog';
const DEFAULT_HIVE_FALLBACKS = [
  'https://api.deathwing.me',
  'https://api.openhive.network',
  'https://techcoderx.com',
];

const parseList = (s) => (s || '')
  .split(/[\s,]+/)
  .map((x) => x.trim())
  .filter(Boolean);

// The known nodes Settings offers to pick from.
export const HIVE_KNOWN_NODES = (() => {
  const primary = import.meta.env.VITE_HIVE_API_URL || DEFAULT_HIVE_PRIMARY;
  const fallbacks = import.meta.env.VITE_HIVE_API_FALLBACKS
    ? parseList(import.meta.env.VITE_HIVE_API_FALLBACKS)
    : DEFAULT_HIVE_FALLBACKS;
  return [...new Set([primary, ...fallbacks])];
})();

// A node picked in Settings (a known one or the viewer's own) instead of the
// automatic choice: it goes first everywhere, the known nodes stay behind it
// as failover (utils/hiveNode.js). Read once at load; Settings reloads the
// page after a change.
export const HIVE_NODE_CHOICE_KEY = 'hive-rpc-node-manual';

export const HIVE_NODE_CHOICE = (() => {
  try {
    const v = (typeof localStorage !== 'undefined' && localStorage.getItem(HIVE_NODE_CHOICE_KEY)) || '';
    return /^https:\/\/[^\s]+$/.test(v) ? v.replace(/\/+$/, '') : null;
  } catch { return null; }
})();
