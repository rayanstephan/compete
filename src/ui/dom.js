// h('div.card', { onclick }, 'text', child): builds elements. Text is always set as text, never as HTML.
export function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  if (props && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') Object.assign(e.style, v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  if (tag.startsWith('button')) e.type = 'button';
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}
export const wipe = (el, ...kids) => { el.replaceChildren(...kids.flat().filter(Boolean)); return el; };
