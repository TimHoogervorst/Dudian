import {catalog} from './catalog.ts';
import {messages} from './reading-types.ts';
import {paragraphCounts,type StoryPlan} from './story-plan.ts';

type FormatPlan=Pick<StoryPlan,'format'|'difficulty'|'storyLevel'|'scenarioOutline'|'targetWords'|'hskLimit'> & {characters?:{beginner?:boolean}};
export function formatRules(plan:FormatPlan){
  const format=plan.format;
  if(plan.characters?.beginner && format?.type==='book')return 'Write a tiny first reading about 包包:1 greeting the learner. One short sentence on one page is enough for each chapter. Use the starter characters and simple repetition.';
  if(format?.type==='dialogue'){
    const count=plan.characters?.beginner?format.people:messages[plan.difficulty];
    return [
      'Write a natural Mandarin messaging conversation with one theme across chapters. Use short colloquial turns, familiar forms of address and natural omissions. Group chats can answer earlier messages after the topic changes; leave enough context to follow the reply.',
      'Each chapter has exactly '+count+' paragraphs, one message per paragraph. Include names (an array of exactly '+format.people+' distinct short display names) and speakers (one zero-based name index per message). Use every participant and keep names in identical order across chapters. Index 0 represents the learner. Use natural Chinese display names. Names are metadata outside the glossary.'
    ].join('\n');
  }
  if(format?.type==='scenario')return [
    'Write a practical Chinese paper document for each scene of this planned errand: '+JSON.stringify(plan.scenarioOutline),
    'Keep times, people, locations and quantities consistent with the plan. Use the same assigned name wherever the document needs to identify that person. Use a role or relationship for unnamed people. Write only what the actual writer would put on the paper. Keep directions to the learner and narration outside the Chinese document. Each document supplies the evidence for its decision.',
    'Use a sections array with one layout role per paragraph. Roles: heading, greeting, body, signature, ingredients, step, field, issuer, date, notice. Give recipes ingredient rows and ordered steps; letters a greeting, body and signature; slips and signs the fields a reader would scan.',
    'Scenario topic characters permitted throughout, including in natural dictionary compounds outside the normal band: '+format.subject.characters+'. They do not consume focus slots.'
  ].join('\n');
  if(format?.stage==='Baby book')return 'Write a very simple baby book. Each chapter has 4 to 8 pages. Each paragraph is one page with exactly one short sentence of at most 12 words. Use repetition and one concrete change per page. End each page after one sentence. Bāobāo may appear. Keep one narrative across all chapters.';
  const cast=!format||format.stage==='Children’s book';
  return [
    cast&&!bookWithCast(plan)?'Write a children’s picture-book adventure with a concrete goal and visible outcome. Use a protagonist from the approved glossary.':
    cast?'The protagonist is always 包包 (Bāobāo), a little cream-colored steamed bun with a green satchel. Use 包包:1 as his name. Write a picture-book adventure with a concrete goal and visible outcome.':'Write a chapter book with a single unfolding plot. Carry clues, motivations or consequences from one scene into the next.',
    'Write approximately '+plan.targetWords+' word occurrences. Every chapter must have '+paragraphCounts[plan.difficulty].join(' to ')+' paragraphs. Aim for 40 segmented words per paragraph.'
  ].join('\n');
}
export function bookWithCast(plan:FormatPlan){
  return (!plan.format || (plan.format.type==='book' && plan.format.stage!=='Chapter book'))&&
    (plan.storyLevel!==undefined||plan.hskLimit===undefined||catalog.usesCharactersThrough('包包',plan.hskLimit));
}
