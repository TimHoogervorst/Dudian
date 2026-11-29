import type {Story} from './store.ts';

export function isTranslation(value:unknown):value is string{
  return typeof value==='string' && /[a-z]/i.test(value) && value.length<=12000;
}

export function untranslated(chapter:Story['chapters'][number]){
  return chapter.paragraphs.flatMap((_,index)=>isTranslation(chapter.translations?.[index])?[]:[index]);
}
