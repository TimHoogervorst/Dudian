// Fixed chapter and reading history for the public demo.
const words = {
  放学: ['fàng xué', 'to finish school for the day'], 的: ['de', 'links a description to a noun'],
  时候: ['shí hou', 'time, moment'], 天: ['tiān', 'sky'], 下雨: ['xià yǔ', 'to rain'],
  了: ['le', 'marks a change or completed action'], 我: ['wǒ', 'I, me'],
  站: ['zhàn', 'to stand'], 在: ['zài', 'at, in'], 门口: ['mén kǒu', 'doorway'],
  看: ['kàn', 'to look at'], 着: ['zhe', 'marks an ongoing action'], 书包: ['shū bāo', 'schoolbag'],
  里: ['lǐ', 'inside'], 只有: ['zhǐ yǒu', 'to have only'], 一本: ['yì běn', 'one volume'],
  书: ['shū', 'book'], 没有: ['méi yǒu', 'to not have'], 伞: ['sǎn', 'umbrella'],
  同桌: ['tóng zhuō', 'deskmate'], 小林: ['Xiǎo Lín', 'Xiao Lin, a name'],
  从: ['cóng', 'from'], 教室: ['jiào shì', 'classroom'], 跑: ['pǎo', 'to run'],
  出来: ['chū lái', 'to come out'], 手里: ['shǒu lǐ', 'in one’s hand'],
  拿: ['ná', 'to hold'], 一把: ['yì bǎ', 'one, for an object with a handle'],
  蓝: ['lán', 'blue'], 他: ['tā', 'he'], 说: ['shuō', 'to say'],
  我们: ['wǒ men', 'we'], 一起: ['yì qǐ', 'together'], 走: ['zǒu', 'to walk'],
  吧: ['ba', 'softens a suggestion'], 外面: ['wài miàn', 'outside'], 雨: ['yǔ', 'rain'],
  越来越: ['yuè lái yuè', 'more and more'], 大: ['dà', 'heavy (of rain)'],
  点: ['diǎn', 'to nod (one’s head)'], 头: ['tóu', 'head'], 撑: ['chēng', 'to hold up'],
  回家: ['huí jiā', 'to go home'], 到: ['dào', 'to arrive at'], 家: ['jiā', 'home'],
  笑: ['xiào', 'to smile'], 谢谢: ['xiè xie', 'to thank'], 你: ['nǐ', 'you'],
  挥: ['huī', 'to wave'], 手: ['shǒu', 'hand'], 明天: ['míng tiān', 'tomorrow'], 见: ['jiàn', 'to see']
};
const paragraphs = [
  ['放学 的 时候 ， 天 下雨 了 。 我 站 在 门口 ， 看 着 书包 。 书包 里 只有 书 ， 没有 伞 。 外面 的 雨 越来越 大 了 。',
    'It started to rain when school let out. I stood in the doorway looking at my schoolbag. There were only books inside, no umbrella. Outside, the rain was getting heavier.'],
  ['同桌 小林 从 教室 里 跑 出来 ， 手里 拿 着 一把 蓝 伞 。 他 说 ： “ 我们 一起 走 吧 ！ ” 我 点 了 点 头 。',
    'My deskmate Xiao Lin ran out of the classroom holding a blue umbrella. “Let’s walk together!” he said. I nodded.'],
  ['我们 撑 着 蓝 伞 走 回家 。 到 了 家 门口 ， 我 笑 着 说 ： “ 谢谢 你 ， 小林 ！ ” 他 挥 挥 手 ， 说 ： “ 明天 见 ！ ”',
    'We walked home under the blue umbrella. When we reached my door, I smiled and said, “Thank you, Xiao Lin!” He waved and said, “See you tomorrow!”']
];
const characters = [
  ['放','fàng','to let go','Learning'], ['学','xué','to study','Strong'],
  ['时','shí','time','Strong'], ['候','hòu','to wait','Learning'],
  ['天','tiān','sky','Strong'], ['下','xià','down','Strong'],
  ['雨','yǔ','rain','Learning'], ['我','wǒ','I, me','Perfect'],
  ['站','zhàn','to stand','Learning'], ['在','zài','at, in','Strong'],
  ['门','mén','door','Strong'], ['口','kǒu','opening','Strong'],
  ['看','kàn','to look','Strong'], ['书','shū','book','Perfect'],
  ['包','bāo','bag','Learning'], ['里','lǐ','inside','Strong'],
  ['本','běn','volume','Learning'], ['伞','sǎn','umbrella','Struggling'],
  ['同','tóng','same','Strong'], ['桌','zhuō','table','Learning'],
  ['小','xiǎo','small','Strong'], ['林','lín','woods','Learning'],
  ['教','jiào','to teach','Learning'], ['室','shì','room','Strong'],
  ['跑','pǎo','to run','Learning'], ['出','chū','out','Strong'],
  ['手','shǒu','hand','Strong'], ['拿','ná','to hold','Struggling'],
  ['把','bǎ','handle','Learning'], ['蓝','lán','blue','Unseen']
];
const history = new Map(characters.map(([glyph,,, status]) => [glyph, status]));
const passage = document.querySelector('#passage');
const lookup = document.querySelector('#lookup');
const dictionary = lookup.closest('aside');
const reader = passage.closest('.reader');
let activeWord;
function closeLookup() {
  activeWord?.classList.remove('selected-word');
  activeWord = null;
  dictionary.hidden = true;
}
function placeLookup() {
  if (!activeWord) return;
  const word = activeWord.getBoundingClientRect();
  const bounds = reader.getBoundingClientRect();
  if (word.bottom < 0 || word.top > innerHeight) {
    closeLookup();
    return;
  }
  const left = Math.min(bounds.right - dictionary.offsetWidth, Math.max(bounds.left, word.left));
  const belowFits = word.bottom + dictionary.offsetHeight + 10 <= innerHeight;
  dictionary.style.left = left - bounds.left - reader.clientLeft + 'px';
  dictionary.style.top = (belowFits ? word.bottom + 8 : word.top - dictionary.offsetHeight - 8) - bounds.top + 'px';
}
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('#passage button, .word-dictionary')) closeLookup();
});
document.addEventListener('focusin', event => {
  if (!passage.contains(event.target)) closeLookup();
});
window.addEventListener('resize', placeLookup);
window.addEventListener('scroll', placeLookup, {passive: true});

function showLookup(button, token) {
  if (activeWord === button) return;
  activeWord?.classList.remove('selected-word');
  activeWord = button;
  button.classList.add('selected-word');
  const [reading, meaning] = words[token];
  const title = element('strong', token);
  title.lang = 'zh-Hans';
  lookup.replaceChildren(title, element('small', reading), element('p', meaning));
  dictionary.hidden = false;
  placeLookup();
}
const announced = new Set();
const notices = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
  let order = 0;
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const glyph = entry.target;
    notices.unobserve(glyph);
    if (announced.has(glyph.dataset.glyph)) continue;
    announced.add(glyph.dataset.glyph);
    const label = element('span', glyph.dataset.label);
    label.className = 'reader-notice';
    label.lang = 'en';
    label.setAttribute('aria-hidden', 'true');
    label.style.setProperty('--delay', order++ * 110 + 'ms');
    glyph.append(label);
  }
});
for (const [line, english] of paragraphs) {
  const paragraph = document.createElement('p');
  let openingQuote = '';
  for (const token of line.split(' ')) {
    if (!words[token]) {
      if (token === '“') openingQuote = token;
      else paragraph.lastElementChild.append(token);
      continue;
    }
    const button = document.createElement('button');
    const syllables = words[token][0].split(' ');
    const labels = [];
    Array.from(token).forEach((glyph, index) => {
      const ruby = element('ruby', glyph);
      ruby.append(element('rt', syllables[index]));
      const status = history.get(glyph);
      if (status === 'Unseen' || status === 'Struggling') {
        ruby.dataset.label = status === 'Unseen' ? 'New' : status;
        ruby.dataset.glyph = glyph;
        labels.push(ruby.dataset.label + ' ' + glyph);
        notices?.observe?.(ruby);
      }
      button.append(ruby);
    });
    button.setAttribute('aria-label', ['Look up ' + token, ...labels].join(' · '));
    button.onpointerenter = event => {
      if (event.pointerType === 'mouse') showLookup(button, token);
    };
    button.onfocus = button.onclick = () => showLookup(button, token);
    const unit = document.createElement('span');
    unit.className = 'reading-unit';
    unit.append(openingQuote, button);
    openingQuote = '';
    paragraph.append(unit);
  }
  const translation = document.createElement('details');
  translation.lang = 'en';
  translation.append(element('summary', 'Show translation'), element('div', english));
  passage.append(paragraph, translation);
}

// Representative points within the platform's reading-strength bands.
const sampleScores = { Unseen: -7, Struggling: -3, Learning: 2, Strong: 10, Perfect: 20 };
const scoreRanges = { Struggling: [-6, 0], Learning: [0, 6], Strong: [6, 20] };
const collection = document.querySelector('#collection');
const detail = document.querySelector('#detail');
const viewport = document.querySelector('.viewport');
const back = document.querySelector('#back');
let selected;
let previewTile;
document.addEventListener('pointerdown', event => {
  if (previewTile && !previewTile.contains(event.target)) {
    previewTile.classList.remove('preview');
    previewTile = null;
  }
});

function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}
function focusDictionaryControl(control) {
  control.focus({preventScroll: true});
  const box = control.getBoundingClientRect();
  if (box.top < 0 || box.bottom > innerHeight) {
    window.scrollBy({top: box.top - innerHeight / 3, behavior: 'instant'});
  }
}
function openEntry(tile, glyph, reading, gloss, status) {
  selected = tile;
  const title = element('h3', glyph);
  title.lang = 'zh-Hans';
  const meter = document.createElement('div');
  meter.className = 'meter';
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-label', 'Reading strength for ' + glyph);
  meter.setAttribute('aria-valuemin', '-7');
  meter.setAttribute('aria-valuemax', '20');
  meter.setAttribute('aria-valuenow', String(sampleScores[status]));
  meter.setAttribute('aria-valuetext', status);
  for (const band of Object.keys(sampleScores)) {
    const segment = element('span', '');
    segment.dataset.status = band;
    segment.title = band === 'Perfect' ? 'Perfect at 20 points' : band;
    if (band === status) {
      const marker = element('i', '');
      const range = scoreRanges[band];
      const fraction = range ? (sampleScores[band] - range[0]) / (range[1] - range[0]) : 0;
      const position = range ? 10 + (band === 'Strong' ? 90 : 80) * fraction : band === 'Perfect' ? 100 : 0;
      marker.style.left = position + '%';
      segment.append(marker);
    }
    meter.append(segment);
  }
  const header = document.createElement('header');
  const badge = element('span', status);
  badge.dataset.status = status;
  header.append(element('small', 'Characters'), badge);
  document.querySelector('#entry').replaceChildren(header, title, element('strong', reading), element('p', gloss), meter);
  collection.inert = true;
  detail.inert = false;
  viewport.classList.add('opened');
  focusDictionaryControl(back);
}
for (const [glyph, reading, gloss, status] of characters) {
  const tile = document.createElement('button');
  tile.className = 'tile';
  tile.dataset.status = status;
  const symbol = element('b', glyph);
  symbol.lang = 'zh-Hans';
  const badge = document.createElement('small');
  badge.append(element('span', status));
  const headword = document.createElement('span');
  headword.className = 'tile-reading';
  headword.append(symbol, element('span', reading));
  const definition = element('span', gloss);
  definition.className = 'tile-gloss';
  tile.append(badge, headword, definition);
  tile.onclick = event => {
    const touch = event.pointerType === 'touch' ||
      (!event.pointerType && event.detail > 0 && matchMedia('(hover: none)').matches);
    if (touch && previewTile !== tile) {
      previewTile?.classList.remove('preview');
      previewTile = tile;
      tile.classList.add('preview');
      return;
    }
    tile.classList.remove('preview');
    previewTile = null;
    openEntry(tile, glyph, reading, gloss, status);
  };
  document.querySelector('#grid').append(tile);
}
function closeEntry() {
  viewport.classList.remove('opened');
  detail.inert = true;
  collection.inert = false;
  focusDictionaryControl(selected);
}
back.onclick = closeEntry;
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  closeLookup();
  if (detail.contains(document.activeElement)) closeEntry();
});

for (const book of document.querySelectorAll('.features .book')) {
  const button = book.querySelector('button');
  const description = book.querySelector('.blurb');
  function reveal(open) {
    button.setAttribute('aria-expanded', String(open));
    description.setAttribute('aria-hidden', String(!open));
  }
  book.onpointerenter = event => {
    if (event.pointerType === 'mouse') reveal(true);
  };
  book.onpointerleave = event => {
    if (event.pointerType === 'mouse' && !button.matches(':focus-visible')) reveal(false);
  };
  button.onfocus = () => {
    if (button.matches(':focus-visible')) reveal(true);
  };
  button.onblur = () => reveal(false);
  button.onclick = () => reveal(button.getAttribute('aria-expanded') !== 'true');
  button.onkeydown = event => {
    if (event.key === 'Escape') reveal(false);
  };
}

// Give a desktop wheel gesture one destination. Taller sections keep native
// scrolling until their last line is visible, including when the page is zoomed.
const screens = Array.from(document.querySelectorAll('main > section, footer'));
const touchPaging = matchMedia('(max-width: 700px) and (prefers-reduced-motion: no-preference)');
let swipe;
window.addEventListener('touchstart', event => {
  swipe = null;
  if (!touchPaging.matches || event.touches.length !== 1 || window.visualViewport?.scale > 1 ||
      event.target.closest('.meaning-card')) return;
  const section = event.target.closest('main > section, footer');
  if (!section) return;
  const {clientX: x, clientY: y} = event.touches[0];
  swipe = {section, x, y};
}, {passive: true});

window.addEventListener('touchmove', event => {
  if (!swipe) return;
  const {clientX, clientY} = event.touches[0];
  const dx = clientX - swipe.x;
  const dy = clientY - swipe.y;
  if (!swipe.target) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
    const forward = dy < 0;
    const box = swipe.section.getBoundingClientRect();
    const target = screens[screens.indexOf(swipe.section) + (forward ? 1 : -1)];
    // Let horizontal carousels and content taller than the screen scroll naturally.
    if (!target || Math.abs(dy) <= Math.abs(dx) ||
        (forward ? box.bottom > innerHeight + 2 : box.top < -2)) {
      swipe = null;
      return;
    }
    swipe.target = target;
    swipe.direction = Math.sign(dy);
  }
  if (event.cancelable) event.preventDefault();
  else swipe = null;
}, {passive: false});

window.addEventListener('touchend', event => {
  if (swipe?.target && (event.changedTouches[0].clientY - swipe.y) * swipe.direction >= 32) {
    swipe.target.scrollIntoView({behavior: 'smooth', block: swipe.target.matches('footer') ? 'end' : 'start'});
  }
  swipe = null;
}, {passive: true});
window.addEventListener('touchcancel', () => { swipe = null; }, {passive: true});

const pagedWheel = matchMedia('(min-width: 701px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
let wheelTimer;
let pagingUntil = 0;
window.addEventListener('wheel', event => {
  if (!pagedWheel.matches || event.ctrlKey || !event.cancelable ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  if (wheelTimer || performance.now() < pagingUntil) {
    event.preventDefault();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelTimer = undefined; }, 140);
    return;
  }
  const forward = event.deltaY > 0;
  const index = screens.findIndex(screen => {
    const box = screen.getBoundingClientRect();
    return forward ? box.bottom > 2 : box.top < innerHeight - 2 && box.bottom > 2;
  });
  if (index < 0) return;
  const box = screens[index].getBoundingClientRect();
  const target = screens[index + (forward ? 1 : -1)];
  if (!target || (forward ? box.bottom > innerHeight + 2 : box.top < -2)) return;
  event.preventDefault();
  pagingUntil = performance.now() + 700;
  target.scrollIntoView({behavior: 'smooth'});
}, {passive: false});

if ('IntersectionObserver' in window) {
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      entry.target.classList.toggle('arrived', entry.isIntersecting);
    }
  }, {threshold: .05});
  const items = document.querySelectorAll('#features h2, #start h2, .demo-intro, .features article, .reader, .viewport, .plans article');
  for (const item of items) {
    if (item.matches('article')) {
      const index = Array.from(item.parentElement.children).indexOf(item);
      item.style.setProperty('--stagger', index * 100 + 'ms');
    }
    reveal.observe(item);
  }
}
