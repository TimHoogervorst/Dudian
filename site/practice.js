(() => {
  const card = document.querySelector('.practice-card');
  const title = document.querySelector('#practice-prompt');
  const controls = document.querySelector('#practice-controls');
  const status = document.querySelector('#practice-status');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');

  function shuffled(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function slide(from, to) {
    if (!motion.matches) return;
    return card.animate([{transform: from}, {transform: to}], {
      duration: 230, easing: 'ease-in-out'
    }).finished;
  }

  function draw(type) {
    const pool = shuffled(characters);
    const count = type === 'choice' ? 1 : 3;
    const targets = pool.slice(0, count).map(([text, pinyin, meaning]) => ({text, pinyin, meaning}));
    const options = shuffled(pool.slice(0, type === 'choice' ? 4 : count).map(row => row[2]));
    const format = practiceFormats[type];
    title.textContent = format.title;
    controls.replaceChildren();
    controls.disabled = false;
    status.textContent = '';
    const showResult = format.render(controls, {targets, options}, async answers => {
      if (controls.disabled) return;
      const hadFocus = card.contains(document.activeElement);
      controls.disabled = true;
      const feedback = targets.map(({meaning}, i) => {
        const chosen = options[answers[i]];
        return {meaning, chosen, correct: meaning === chosen};
      });
      status.textContent = showResult(feedback);
      if (type === 'match') {
        // Use the vacated word bank for corrections so feedback fits beside each pair.
        const homes = controls.querySelectorAll('.meaning-home');
        controls.querySelectorAll('.practice-slot').forEach((slot, index) => {
          const correction = slot.querySelector('.match-correction');
          if (correction) homes[index].append(correction);
        });
      }
      const missed = feedback.some(row => !row.correct);
      const delay = missed ? (type === 'choice' ? 1650 : 3200) : 850;
      await new Promise(resolve => setTimeout(resolve, delay));
      await slide('translateX(0)', 'translateX(-110%)');
      draw(type === 'choice' ? 'match' : 'choice');
      if (hadFocus && (document.activeElement === document.body || card.contains(document.activeElement))) {
        title.focus({preventScroll: true});
      }
      await slide('translateX(110%)', 'translateX(0)');
    });
  }

  draw('choice');
})();
