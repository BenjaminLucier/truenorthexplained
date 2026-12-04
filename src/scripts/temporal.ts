/**
 * Import first in any browser script that uses Temporal: browsers without native Temporal get the
 * polyfill (its own chunk), others skip it. Build-time code runs in Node, which has Temporal.
 */
if (!("Temporal" in globalThis)) await import("temporal-polyfill/global");
