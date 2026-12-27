const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta']);

/**
 * What of a piece of markup the stylesheet and the reader see: each element with its classes, and the
 * texts, in order. Dialogs, `noscript` fallbacks and hidden inputs are left out, as are the wiring
 * attributes (htmx in the markup of the removed views, React in Next).
 */
export function outline(html: string): string[] {
  const visible = html
    // The app's `Select` stands for a `<select>`, and closed it shows only the option it holds.
    .replace(/<button\b[^>]*\sdata-select="[^"]*"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>[\s\S]*?<\/button>/g, '<select>$1</select>')
    .replace(/<dialog\b[\s\S]*?<\/dialog>/g, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/g, '')
    .replace(/<input type="hidden"[^>]*>/g, '');
  return [...visible.matchAll(/<(\/?)([a-z0-9]+)\b([^>]*)>|([^<]+)/g)].flatMap((m) => {
    const [, closing, tag, attrs, plain] = m;
    if (tag) {
      // A void element has no end; `<path />` and `<path></path>` are the same element.
      if (closing) return VOID.has(tag) ? [] : [`/${tag}`];
      const cls = attrs!.match(/\sclass="([^"]*)"/)?.[1]?.trim().split(/\s+/).join('.');
      const open = cls ? `${tag}.${cls}` : tag;
      return attrs!.endsWith('/') && !VOID.has(tag) ? [open, `/${tag}`] : [open];
    }
    const text = plain!.replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    return text ? [`"${text}"`] : [];
  });
}
