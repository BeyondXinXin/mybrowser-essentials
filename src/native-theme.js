export const themeAttributes = ['data-theme', 'data-color-mode', 'data-bs-theme', 'data-mantine-color-scheme'];
const undo = [];
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let canvas;

// CSS can return rgb(), oklch(), color(display-p3 ...), or a transparent color.
function brightness(element) {
  const style = getComputedStyle(element);
  let color = style.backgroundColor;
  // A theme transition can still be showing its old color immediately after a switch.
  const transition = element.getAnimations().find(effect => effect.transitionProperty === 'background-color');
  if (transition) color = transition.effect.getKeyframes().at(-1)?.backgroundColor || color;
  if (color === 'rgba(0, 0, 0, 0)' || color === 'transparent') return null;
  if (!canvas) {
    const sample = document.createElement('canvas');
    sample.width = sample.height = 1;
    canvas = sample.getContext('2d', { willReadFrequently: true });
  }
  canvas.clearRect(0, 0, 1, 1);
  canvas.fillStyle = color;
  canvas.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
  if (a < 255 && ['fixed', 'absolute'].includes(style.position)) return null;
  return a >= 180 ? .213 * r + .715 * g + .072 * b : null;
}

function pageIsDark() {
  const root = document.documentElement;
  const scheme = getComputedStyle(root).colorScheme;
  const darkCanvas = /\bdark\b/.test(scheme) && (!/\blight\b/.test(scheme) || systemDark.matches);
  const cache = new Map();
  function background(element) {
    if (!cache.has(element)) cache.set(element, brightness(element));
    return cache.get(element);
  }
  const fallback = background(document.body) ?? background(root) ?? (darkCanvas ? 0 : 255);
  const ignored = new Map();
  function isOverlay(element) {
    if (!element || element === root || element === document.body) return false;
    if (!ignored.has(element)) {
      const style = getComputedStyle(element);
      const backdrop = ['fixed', 'absolute'].includes(style.position) && Number(style.opacity) < 1;
      ignored.set(element, backdrop || element.matches('dialog, [role="dialog"], [aria-modal="true"]') || isOverlay(element.parentElement));
    }
    return ignored.get(element);
  }
  let darkPoints = 0;
  for (const [x, y] of [[.25,.3], [.75,.3], [.5,.5], [.25,.75], [.75,.75]]) {
    const stack = document.elementsFromPoint(innerWidth * x, innerHeight * y);
    const surface = stack.find(element => !isOverlay(element) && background(element) !== null);
    if ((surface ? background(surface) : fallback) < 100) darkPoints++;
  }
  return darkPoints >= 3;
}

export function releaseNativeTheme() {
  while (undo.length) undo.pop()();
}

function tryDeclaredTheme(element, hints) {
  for (const attr of themeAttributes) {
    const old = element.getAttribute(attr);
    if (old === null ? !hints.has(attr) : !['light', 'auto', 'system', 'default', ''].includes(old.toLowerCase())) continue;
    element.setAttribute(attr, 'dark');
    undo.push(() => {
      if (element.getAttribute(attr) !== 'dark') return;
      if (old === null) element.removeAttribute(attr);
      else element.setAttribute(attr, old);
    });
    if (pageIsDark()) return true;
    undo.pop()();
  }
  for (const [light, dark] of [['light', 'dark'], ['theme-light', 'theme-dark'], ['light-theme', 'dark-theme']]) {
    const hadLight = element.classList.contains(light);
    if (element.classList.contains(dark) || (!hadLight && !hints.has(dark))) continue;
    if (hadLight) element.classList.remove(light);
    element.classList.add(dark);
    undo.push(() => {
      if (!element.classList.contains(dark)) return;
      element.classList.remove(dark);
      if (hadLight) element.classList.add(light);
    });
    if (pageIsDark()) return true;
    undo.pop()();
  }
  return false;
}

function inspectStyles() {
  const media = new Set();
  const seen = new Set();
  const hints = new Set();
  function inspectMedia(query) {
    if (query && /\(\s*prefers-color-scheme\s*:/i.test(query.mediaText)) media.add(query);
  }
  function visit(rules) {
    for (const rule of rules) {
      if (rule.selectorText) {
        for (const match of rule.selectorText.matchAll(/\.(dark|theme-dark|dark-theme)(?![\w-])/g)) hints.add(match[1]);
        for (const match of rule.selectorText.matchAll(/\[(data-[\w-]+)\s*=\s*["']?dark["']?\s*\]/gi)) hints.add(match[1]);
      }
      if (rule.type === CSSRule.IMPORT_RULE && rule.styleSheet) inspect(rule.styleSheet);
      inspectMedia(rule.media);
      if (rule.cssRules?.length) visit(rule.cssRules);
    }
  }
  function inspect(sheet) {
    if (seen.has(sheet) || sheet.disabled || sheet.ownerNode?.classList?.contains('darkreader')) return;
    seen.add(sheet);
    inspectMedia(sheet.media);
    try { visit(sheet.cssRules); } catch { /* Cross-origin stylesheets may be opaque. */ }
  }
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) inspect(sheet);
  return { media, hints };
}

export function useNativeTheme() {
  if (pageIsDark()) return true;
  const root = document.documentElement;
  const { media, hints } = inspectStyles();
  if (tryDeclaredTheme(root, hints) || tryDeclaredTheme(document.body, hints)) return true;

  const scheme = getComputedStyle(root).colorScheme + ' ' +
    (document.querySelector('meta[name="color-scheme" i]')?.content || '');
  if (/\bdark\b/.test(scheme)) {
    const old = root.style.getPropertyValue('color-scheme');
    const priority = root.style.getPropertyPriority('color-scheme');
    root.style.setProperty('color-scheme', 'dark', 'important');
    undo.push(() => {
      if (root.style.getPropertyValue('color-scheme') === 'dark') root.style.setProperty('color-scheme', old, priority);
    });
  }
  if (!systemDark.matches) {
    for (const query of media) {
      const old = query.mediaText;
      const dark = old.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi,
        (_, value) => value.toLowerCase() === 'dark' ? '(min-width: 0px)' : '(width < 0px)');
      if (dark === old) continue;
      try {
        query.mediaText = dark;
        const applied = query.mediaText;
        undo.push(() => { if (query.mediaText === applied) query.mediaText = old; });
      } catch { /* Some browser-owned MediaLists are read-only. */ }
    }
  }
  if (pageIsDark()) return true;
  releaseNativeTheme();
  return false;
}
