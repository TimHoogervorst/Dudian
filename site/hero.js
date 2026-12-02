(() => {
const scenes = [
  {lines:['你想喝什么？','一杯茶，谢谢。'], word:'茶'},
  {lines:['雨停了。','她推开窗，看见楼下那只猫。'], word:'窗'},
  {lines:['我们走哪条路？','沿着河走吧。'], word:'河'},
  {lines:['书里夹着一张车票。','她还记得那天的风。'], word:'风'},
  {lines:['这是谁的伞？','是我的，谢谢你。'], word:'伞'},
  {lines:['天刚亮。','街角的小店开了门。'], word:'门'},
  {lines:['月亮出来了。','湖面上亮起一条银线。'], word:'月'},
  {lines:['你听见了吗？','树上有只鸟。'], word:'鸟'},
  {lines:['灯还亮着。','有人在窗边看书。'], word:'灯'},
  {lines:['要一起走吗？','好呀，等我一下。'], word:'走'},
  {lines:['船靠岸了。','爷爷提着鱼回来了。'], word:'鱼'},
  {lines:['花开了吗？','你看，开了三朵。'], word:'花'},
  {lines:['这些不是你们要找的机器人。','哦，那你们走吧。'], word:'找'},
  {lines:['我爱你。','我也爱你。','我最爱你。','我最爱你！'], word:'爱'},
];
const hero = document.querySelector('.hero');
const foreground = hero.querySelector('.hero-copy');
const backdrop = hero.querySelector('.ink-passages');
const painting = hero.querySelector('.landscape');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let arrival;
let visible = true;

const touchesInk = mountSiteLandscape(painting, foreground, motion, hero);

function fits(rect, occupied) {
  const bounds = backdrop.getBoundingClientRect();
  const gap = 12;
  if (rect.left < bounds.left + gap || rect.top < bounds.top + gap ||
      rect.right > bounds.right - gap || rect.bottom > bounds.bottom - gap) return false;
  if (occupied.some(other => rect.left < other.right + gap && rect.right > other.left - gap &&
      rect.top < other.bottom + gap && rect.bottom > other.top - gap)) return false;

  return !touchesInk(rect.left, rect.top, rect.width, rect.height);
}

function addPassage(occupied) {
  const available = scenes.filter(scene => !Array.from(backdrop.children).some(node => node.dataset.word === scene.word));
  const scene = available[Math.floor(Math.random() * available.length)];
  const passage = document.createElement('div');
  passage.dataset.word = scene.word;
  passage.style.setProperty('--life', (12 + Math.random() * 32) + 's');
  scene.lines.forEach((line, rowIndex) => {
    const row = document.createElement('div');
    Array.from(line).forEach((character, column) => {
      const glyph = document.createElement('span');
      glyph.textContent = character;
      glyph.style.setProperty('--delay', (rowIndex * 1.8 + column * .12) + 's');
      if (character === scene.word) glyph.className = 'highlight';
      row.append(glyph);
    });
    passage.append(row);
  });
  backdrop.append(passage);
  const bounds = backdrop.getBoundingClientRect();
  const {width, height} = passage.getBoundingClientRect();
  for (let attempt = 0; attempt < 64; attempt++) {
    const x = 12 + Math.random() * (bounds.width - width - 24);
    const y = 12 + Math.random() * (bounds.height - height - 24);
    if (!fits(new DOMRect(bounds.left + x, bounds.top + y, width, height), occupied)) continue;
    passage.style.left = x + 'px';
    passage.style.top = y + 'px';
    return;
  }
  passage.remove();
}

function layout() {
  clearTimeout(arrival);
  const paused = document.hidden || !visible;
  hero.classList.toggle('paused', paused);
  if (paused) return;
  const bounds = backdrop.getBoundingClientRect();
  const card = foreground.getBoundingClientRect();
  const cardArea = card.width * card.height;
  const density = (bounds.width * bounds.height - cardArea) / Math.max(1, 1920 * 1080 - cardArea);
  const limit = motion.matches ? 1 : Math.max(1, Math.min(4, Math.round(4 * density)));
  const occupied = [card];
  for (const passage of Array.from(backdrop.children)) {
    const rect = passage.getBoundingClientRect();
    if (occupied.length <= limit && fits(rect, occupied)) occupied.push(rect);
    else passage.remove();
  }
  if (backdrop.childElementCount < limit) addPassage(occupied);
  if (!motion.matches && backdrop.childElementCount < limit) {
    arrival = setTimeout(layout, 700 + Math.random() * 3600);
  }
}

backdrop.addEventListener('animationend', event => {
  if (event.animationName !== 'passage-life') return;
  event.target.remove();
  layout();
});
painting.addEventListener('landscape-layout', layout);
const resize = new ResizeObserver(layout);
for (const node of [hero, foreground]) resize.observe(node);
motion.addEventListener('change', layout);
document.addEventListener('visibilitychange', layout);
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    layout();
  }).observe(hero);
}
layout();
})();
