export const defaults = {
  newtabUrl: 'https://navigation.beyondxin.com/',
  groupMode: 'ungroup',
  darkMode: 'system',
  darkExceptions: [],
};

export function webUrl(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      return url;
    }
  } catch {
    return null;
  }
  return null;
}

export function isDarkException(host, exceptions) {
  const hostname = host.replace(/\.$/, '');
  return exceptions.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}
