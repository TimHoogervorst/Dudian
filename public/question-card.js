import {el} from './ui.js';
import {addSpeaker} from './reader-audio.js';

export function comprehensionChoices(answers){
  const grid=el('div',null,'check-choices comprehension-choices');
  const longest=Math.max(...answers.map(text=>Array.from(text).length));
  grid.style.setProperty('--characters-per-line',String(Math.max(1,Math.ceil(longest/2))));
  return grid;
}

export function gradeChoice(button,index,choice,correct){
  if(index===correct)button.classList.add('check-correct');
  else if(index===choice)button.classList.add('check-wrong');
}

export function answerFeedback(options,choice,correct){
  const text=correct===choice?'Correct. ':'Your answer: '+options[choice]+' · Correct answer: '+options[correct]+'. ';
  const feedback=el('p',text,'check-feedback');
  feedback.setAttribute('role','status');
  return feedback;
}

export function questionCard({number,total,title,audio,signal,className='check-card'}){
  const card=el('section',null,className);
  const prompt=el('h2');
  prompt.append(title);
  card.append(el('p','Question '+number+' of '+total,'overline'),prompt);
  if(audio)addSpeaker(card,'Listen to question '+number+' and answers',audio,signal);
  return {card,prompt};
}
