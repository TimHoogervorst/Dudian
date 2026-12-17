import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {formats} from '../public/practice-formats.js';
import {tapMatching} from '../public/tap-matching.js';

function controls(t){
  const {document,window}=parseHTML('<html><body><fieldset class="numbered"></fieldset></body></html>');
  for(const [name,value] of Object.entries({document,window,matchMedia:()=>({matches:true})})){
    const prior=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>prior?Object.defineProperty(globalThis,name,prior):Reflect.deleteProperty(globalThis,name));
  }
  return document.querySelector('fieldset')!;
}

test('numbered choices submit immediately and highlight the target inside its example',t=>{
  const card=controls(t);
  const submissions:number[][]=[];
  const feedback=formats.choice.render(card,{
    targets:[{text:'鸡',pinyin:'jī'}],exampleWord:'鸡蛋',options:['cat','chicken']
  },answers=>submissions.push(answers));
  assert.equal(card.querySelector('.practice-word strong').textContent,'鸡');
  card.practiceKey('2');
  assert.deepEqual(submissions,[[1]]);
  feedback([{chosen:'chicken',meaning:'chicken',correct:true}]);
  assert.equal(card.querySelector('[data-result=correct] .practice-number').textContent,'2');
});

test('phone matching accepts either order, locks a miss and lets another row reuse the meaning',t=>{
  const card=controls(t);
  const submissions:number[][]=[];
  const finish=tapMatching(card,{
    targets:[{text:'生日',pinyin:'shēng rì'},{text:'生',pinyin:'shēng'},{text:'日',pinyin:'rì'}],
    options:['day','birthday','to grow']
  },['birthday','to grow','day'],answers=>submissions.push(answers));
  assert.equal(card.querySelector('.button,.practice-slot'),null);
  const [birthday,grow,day]=card.querySelectorAll('.tap-chinese');
  const [englishDay,englishBirthday,englishGrow]=card.querySelectorAll('.tap-meaning');
  birthday.click();
  englishGrow.click();
  assert.equal(birthday.dataset.result,'miss');
  assert(birthday.disabled);
  assert(!englishGrow.disabled);
  englishGrow.click();
  grow.click();
  assert.equal(grow.dataset.result,'correct');
  assert(englishGrow.disabled);
  assert.equal(submissions.length,0);
  englishBirthday.click();
  englishBirthday.click();
  assert.equal(card.querySelector('[aria-pressed=true]'),null);
  day.click();
  englishDay.click();
  assert.deepEqual(submissions,[[2,2,0]]);
  const caption=birthday.querySelector('.match-correction');
  assert.equal(card.querySelector('.tap-board.completed'),null);
  assert.equal(finish([{correct:false,meaning:'birthday'},{correct:true},{correct:true}]),'2 of 3 correct');
  assert(card.querySelector('.tap-board.completed'));
  assert.equal(birthday.querySelector('.match-correction'),caption);
  assert.equal(caption.textContent,'birthday');
});

test('matching keeps assigned labels visible, allows swaps and grades only after Check',t=>{
  const card=controls(t);
  const submissions:number[][]=[];
  const feedback=formats.match.render(card,{
    targets:[{text:'狗',pinyin:'gǒu'},{text:'猫',pinyin:'māo'}],options:['cat','dog']
  },answers=>submissions.push(answers));
  const check=card.querySelector('.button');
  card.practiceKey('1');
  card.practiceKey('Escape');
  assert.equal(card.querySelector('[aria-pressed=true]'),null);
  card.querySelector('.meaning-card').click();
  card.querySelector('.empty-slot').click();
  assert(check.disabled);
  assert.match(card.querySelector('.assigned-label').textContent,/cat/);
  assert.equal(card.querySelectorAll('.assigned').length,1);
  for(const key of '2212')card.practiceKey(key);
  assert(!check.disabled);
  assert.equal(card.querySelector('[data-result]'),null);
  assert.deepEqual(submissions,[]);
  check.click();
  assert.deepEqual(submissions,[[1,0]]);
  feedback([{correct:true},{correct:true}]);
  assert.equal(card.querySelectorAll('[data-result=correct]').length,2);
});
