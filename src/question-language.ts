import type {ChapterQuestion,QuizText} from './store.ts';

export const questionTemplates=['event-detail','meaning-in-context','speaker-intent','apply-rule'] as const;
export type QuestionTemplate=typeof questionTemplates[number];

export function hasQuestionBlank(prompt:QuizText){
  return /[_＿]/.test(prompt.zh+prompt.en);
}

export function questionLanguages(level:number|undefined,q:ChapterQuestion){
  const prompt=level!==undefined && level<=0.5?'en':'zh';
  // Older blank questions predate explicit templates.
  const meaning=q.template==='meaning-in-context'||(!q.template && hasQuestionBlank(q.prompt));
  return {prompt,choices:meaning?'en':prompt} as const;
}
