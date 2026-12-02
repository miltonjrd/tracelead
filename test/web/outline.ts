/**
 * What of a piece of markup the stylesheet and the reader see: each element with its classes, and the
 * texts, in order. Dialogs, `noscript` fallbacks and hidden inputs are left out, as are the wiring
 * attributes (htmx on one side, React on the other).
 */
export function outline(html: string): string[] {
  const visible = html
    .replace(/<dialog\b[\s\S]*?<\/dialog>/g, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/g, '')
    .replace(/<input type="hidden"[^>]*>/g, '');
  return [...visible.matchAll(/<([a-z0-9]+)\b([^>]*)>|([^<]+)/g)].flatMap((m) => {
    if (m[1]) {
      const cls = m[2]!.match(/\sclass="([^"]*)"/)?.[1]?.trim().split(/\s+/).join('.');
      return [cls ? `${m[1]}.${cls}` : m[1]];
    }
    const text = m[3]!.replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    return text ? [`"${text}"`] : [];
  });
}
