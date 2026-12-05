// Shell code (InfoHint, HelpSheet): no imports.

/**
 * A telemetry id from a code-defined label ("Time control" becomes `time-control`): lowercase words
 * joined by dashes, at most 40 characters, starting with a letter. Never pass text a person typed.
 */
export function slugId(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
    .replace(/\d{6,}/g, 'n');
  return /^[a-z]/.test(slug) ? slug : `x-${slug || 'none'}`;
}
