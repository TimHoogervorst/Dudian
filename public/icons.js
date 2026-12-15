const paths = {
  home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3Z',
  document: 'M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6',
  filters: 'M3 6h4m4 0h10M3 18h10m4 0h4M9 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4Zm6 12a2 2 0 1 0 0 4 2 2 0 1 0 0-4Z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.5 2.6C12 12.5 12 13 12 14m0 3v.1',
  thumb: 'M3 10h4v11H3zM7 11l5-6V2c2 0 3 1 3 3l-1 5h5a2 2 0 0 1 2 2.4l-1.4 6.8A2 2 0 0 1 17.6 21H11l-4-2',
  copy: 'M8 8h12v13H8zM16 5V3H4v13h1',
  close: 'm6 6 12 12M18 6 6 18',
  closedBook: 'M6 3h13v18H7a3 3 0 0 1-3-3V6a3 3 0 0 1 2-3Zm13 14H7a3 3 0 0 0-3 2',
  chevronLeft: 'm15 5-7 7 7 7',
  chevronRight: 'm9 5 7 7-7 7',
  circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0Z',
  check: 'm4 12 5 5L20 6',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  alert: 'm12 3 10 18H2Zm0 6v5m0 2v1',
  minus: 'M5 12h14',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 7 0 0 1 16 0v2',
  logout: 'M10 4H4v16h6m4-12 4 4-4 4m-6-4h10',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eyeOff: 'M3 3l18 18M9 5.5A12 12 0 0 1 12 5c6.5 0 10 7 10 7a21 21 0 0 1-3.2 4M6 6.9A21 21 0 0 0 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.2',
  speaker: 'M3 9h4l5-5v16l-5-5H3Zm13-2a7 7 0 0 1 0 10m3-13a11 11 0 0 1 0 16',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  bookmark: 'M6 3h12v18l-6-4-6 4Z',
  newspaper: 'M3 4h15v14a2 2 0 0 0 4 0V8h-4M3 4v14a2 2 0 0 0 2 2h15M6 8h4v4H6zM13 8h2m-2 4h2m-9 4h9',
  conversation: 'M3 3h13v10H8l-5 4ZM19 8h2v13l-5-4h-5v-1',
  microphone: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0Zm-4 6a7 7 0 0 0 14 0m-7 7v3m-4 0h8',
  headphones: 'M3 14v-2a9 9 0 0 1 18 0v2M3 13h3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2Zm18 0h-3a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1a2 2 0 0 0 2-2Z',
  easy: 'M2 19h20M4 19l6-9 6 9',
  medium: 'M2 19h20M2 19l6-8 3 4 5-10 6 14',
  hard: 'M1 19h22M1 19l5-8 3 4 5-12 9 16m-12-9 3 1 2-3',
  short: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 4v5l4-2',
  long: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 4v10',
  book: 'M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Zm0 0v15',
  books: 'M3 4h4v16H3z M9 6h4v14H9z M15 5l4-1 4 15-4 1z',
  pencil: 'm4 15 12-12 4 4L8 19l-5 1zM14 5l4 4',
  dictionary: 'M5 18V5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1 0-4h12M9 13l3-7 3 7m-5-2h4',
  settings: 'm10 3 .5-1h3l.5 2 2 .9 2-.7 2 2-1 2 .9 2 2.1.8v3l-2.1.6-.9 2 1 2-2 2-2-.8-2 1-.5 1.7h-3L10 20l-2-.9-2 .8-2-2 1-2-.9-2L2 13v-3l2.1-.6L5 7.5l-1-2 2-2 2 .8 2-.8ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  flag: 'M4 21V4m0 1c5-5 10 4 16 0v10c-6 4-11-5-16 0',
};

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ui-icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
