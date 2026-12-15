import type {ChapterQuestion, QuizText, Story} from './store.ts';
import type {StoryPlan} from './story-plan.ts';
import type {CandidateWriter} from './story-generation.ts';
import {storyDifficulty} from './story-difficulty.ts';
import {hasQuestionBlank,questionTemplates} from './question-language.ts';

type Chapter=Story['chapters'][number];
type QuestionPlan=Pick<StoryPlan,'difficulty'|'characters'|'storyLevel'|'newCharacters'|'reviewCharacters'|'newWords'|'reviewWords'|'compound'>;
const segmenter=new Intl.Segmenter('zh-Hans',{granularity:'word'});
const punctuation=/^[，。！？、；：“”‘’（）…—《》,.!?:;]+$/u;

export async function generateQuestions(chapter:Chapter,plan:QuestionPlan,words:string[],write:CandidateWriter,
  examTargets?:string[],requestedCount?:number,siblings:ChapterQuestion[]=[]) {
  const count=requestedCount??examTargets?.length??(plan.characters?.beginner?1:storyDifficulty[plan.difficulty].questions);
  const allowed=new Set(words);
  const beginner=plan.storyLevel!==undefined && plan.storyLevel<=0.5;
  const assigned=chapter.focus?new Set(chapter.focus):null;
  const targetChars=new Set([...plan.newCharacters,...plan.reviewCharacters??[]].filter(c=>!assigned||assigned.has(c)));
  const source=chapter.paragraphs.map((tokens,i)=>
    'Paragraph '+i+(chapter.names && chapter.speakers?' (speaker '+chapter.names[chapter.speakers[i]]+')':'')+(chapter.sections?' ('+chapter.sections[i]+')':'')+': '+tokens.map((t,j)=>j+'='+t.text+(t.generalMeaning?' (general meaning only; cannot cite)':'')).join(' '));
  const instructions=[
    'Write a chapter comprehension check. Return JSON {"questions":[...]} only.',
    ...(chapter.situation?['Situation: '+chapter.situation+'. Ask what the learner should do. Verify every detail against the situation and document. Cite the decisive word in the document.']:[]),
    'Write exactly '+count+' factual comprehension question(s) about this chapter. Test a different detail in each, drawing on different sentences and teaching targets where possible. Use three plausible distinct choices per question, exactly one supported by the cited sentence. Vary correct answer positions.',
    ...(siblings.length?['Avoid the details already tested by these other questions: '+JSON.stringify(siblings.map(q=>q.prompt))]:[]),
    'Choose a template that fits the evidence. Include template: event-detail (who, what, where, when), meaning-in-context (interpret a word or a quoted sentence with a ___ blank), speaker-intent (purpose of a line), or apply-rule (apply a stated rule or schedule to a concrete case).',
    'Assume the passage is open. Character matching alone must never solve the question. For a blank, use meaning-in-context: quote the Chinese sentence with ___ in place of the cited word in both versions of the prompt. The correct English choice is its meaning in that sentence.',
    'At every level, prompt.en must ask the question in English, even when the learner sees prompt.zh. For a blank, wrap the chapter excerpt in an English question, for example "en":"Which meaning fits the blank in “他等了___。”?"',
    'Keep choices short and parallel: one word or a short phrase whenever possible. Use plausible alternatives of the same kind. Vary templates when the passage supports it.',
    beginner?'The learner sees English prompts and choices, including the Chinese excerpt being interpreted.':'The learner sees Chinese prompts and Chinese choices, except meaning-in-context always uses English choices.',
    'Each question has prompt, choices, correct (0-2), word (the exact tested Chinese word), paragraph and token (its zero-based indices in the source), and characters (explicitly tested target characters within that word, or []).',
    'For each displayed Chinese part supply {"zh":["segmented","words"],"en":"natural English translation"}. For parts displayed in English, supply {"en":"English text"}. Use only approved words, punctuation and ___ blanks in Chinese.',
    'Prioritize these teaching or review words where they occur: '+[...plan.newWords,...plan.reviewWords,plan.compound].filter(w=>w&&(!assigned||assigned.has(w))).join('、'),
    ...(examTargets?['Test each of these words exactly once as the cited word: '+examTargets.join('、')]:[]),
    'Use only allowed Chinese words and participant names for the Chinese wording in prompts and choices. Cite an ordinary vocabulary word as the learning target.',
    'Eligible target characters: '+[...targetChars].join('、'),
    'Allowed words: '+words.join('、'),
    'Chapter paragraphs with indexed tokens:',...source
  ].join('\n');
  function bilingual(value:any,field:string,englishOnly=false):QuizText {
    if(field==='prompt'){
      const en=value?.en;
      const guidance='Write an English question. For a blank, keep the quoted Chinese excerpt with ___ in that question.';
      if(en===undefined)throw Error('prompt.en is missing. '+guidance);
      if(typeof en!=='string')throw Error('prompt.en must be a string. '+guidance);
      if(!en.trim())throw Error('prompt.en is empty. '+guidance);
      if(!/[a-z]/i.test(en))throw Error('prompt.en lacks English wording. '+guidance);
    }else if(typeof value?.en!=='string'||!/[a-z0-9]/i.test(value.en)){
      throw Error(field+'.en needs an English translation.');
    }
    if(englishOnly && value.zh===undefined)return {zh:'',en:value.en.trim(),words:[]};
    const chunks=Array.isArray(value.zh)?value.zh:[value.zh];
    const words:string[]=[];
    for(const chunk of chunks){
      if(typeof chunk!=='string')throw Error(field+'.zh needs Chinese text split into words.');
      for(const part of chunk.match(/\p{Script=Han}+|[^\s\p{Script=Han}]+/gu)??[]){
        if(allowed.has(part)||punctuation.test(part)||/^_+$/.test(part)){words.push(part);continue;}
        for(const {segment} of segmenter.segment(part)){
          if(!allowed.has(segment)&&!punctuation.test(segment)&&!/^_+$/.test(segment))throw Error(field+'.zh contains “'+segment.slice(0,60)+'”. Rephrase using only approved words.');
          words.push(segment);
        }
      }
    }
    if(!words.some(w=>allowed.has(w)))throw Error(field+'.zh needs at least one approved word.');
    return {zh:words.join(''),words,en:value.en.trim()};
  }
  function validate(q:any):ChapterQuestion {
    const occurrence=chapter.paragraphs[q?.paragraph]?.[q?.token];
    if(!Number.isInteger(q?.paragraph)||!Number.isInteger(q?.token)||!occurrence?.entry||occurrence.generalMeaning||occurrence.entry!==q.word||occurrence.sense===undefined)
      throw Error('Cite the paragraph and token index of a vocabulary word.');
    if(!Array.isArray(q.characters)||!q.characters.every((c:unknown)=>typeof c==='string' && targetChars.has(c) && occurrence.text.includes(c)))
      throw Error('Use only eligible target characters from the cited word.');
    if(!Number.isInteger(q.correct)||q.correct<0||q.correct>2||!Array.isArray(q.choices)||q.choices.length!==3)
      throw Error('Supply three choices and a correct index from 0 to 2.');
    const prompt=bilingual(q.prompt,'prompt',beginner);
    const blank=hasQuestionBlank(prompt);
    const template=q.template??(blank?'meaning-in-context':'event-detail');
    if(!questionTemplates.includes(template)||blank && template!=='meaning-in-context')throw Error('Use a supported template and meaning-in-context for every blank.');
    if(blank && (!/[_＿]/.test(prompt.en)||!/\p{Script=Han}/u.test(prompt.en)))throw Error('Include the quoted Chinese sentence and blank in the English prompt.');
    const englishChoices=beginner||template==='meaning-in-context';
    const choices:QuizText[]=q.choices.map((item:unknown,i:number)=>bilingual(item,'choices['+i+']',englishChoices));
    if(new Set(choices.map(c=>c.en.toLowerCase())).size!==3||!englishChoices && new Set(choices.map(c=>c.zh)).size!==3)throw Error('Supply distinct choices.');
    if(englishChoices && choices.some(c=>/\p{Script=Han}/u.test(c.en)))throw Error('Use English meanings for the choices.');
    return {template,prompt,choices,correct:q.correct,paragraph:q.paragraph,token:q.token,
      word:occurrence.entry,sense:occurrence.sense,characters:[...new Set<string>(q.characters)]};
  }
  let prompt=instructions;
  const failures:string[]=[];
  for(let attempt=0;;attempt++){
    const raw=await write(prompt);
    try{
      const {questions}=JSON.parse(raw);
      if(!Array.isArray(questions)||questions.length!==count)throw Error('Expected exactly '+count+' question(s).');
      const checked=questions.map((question,index)=>{
        try{return validate(question);}
        catch(error){
          const template=questionTemplates.includes(question?.template)?' ('+question.template+')':'';
          throw Error('Question '+(index+1)+template+': '+(error instanceof Error?error.message:'Invalid question.'));
        }
      });
      if(examTargets?.some(word=>!checked.some(q=>q.word===word)))throw Error('Test every assigned word exactly once.');
      const key=(q:ChapterQuestion)=>(beginner?q.prompt.en:q.prompt.zh).toLowerCase().replace(/[\p{P}\s]/gu,'');
      const seen=new Set(siblings.map(key));
      const expected=seen.size+count;
      for(const q of checked)seen.add(key(q));
      if(seen.size!==expected)throw Error('Ask a distinct question about a different chapter detail each time.');
      return checked;
    }catch(error){
      const message=error instanceof Error?error.message:'Invalid question.';
      failures.push('Attempt '+(attempt+1)+': '+message);
      if(attempt===2)throw Error('Unable to prepare questions for '+chapter.title+'. '+failures.join(' '));
      prompt=instructions+'\nPrevious draft:\n'+raw.slice(0,6000)+'\nCorrection needed: '+message+' Preserve valid questions and return the complete corrected JSON.';
    }
  }
}
