import {readFileSync} from 'node:fs';
import type {PoolClient} from 'pg';
import type {Story,Token} from './store.ts';
import {dictionaryTokens} from './cover-text.ts';
import {coverTemplate} from './cover-template.ts';
import {catalog} from './catalog.ts';

type Manuscript={
  id:string;title:string;teaser:string;focus?:string;level:number;day:number;type?:'dialogue'|'book';
  chapters:{title?:string;zh:string;en:string;evidence:string;scene?:string;focus?:string;
    questions:{prompt:string;choices:string[];correct:number}[]}[];
};
function read(name:string):Manuscript[]{
  return JSON.parse(readFileSync(new URL('../data/tutorial/'+name+'.json',import.meta.url),'utf8'));
}
export const core=read('core');
export const extras=read('extras');
export const glosses:Record<string,string>=JSON.parse(readFileSync(new URL('../data/tutorial/glosses.json',import.meta.url),'utf8'));
const cast:Token[]=[
  {text:'包包',cast:'baobao',pinyin:'Bāobāo',meaning:'Bāobāo, our steamed-bun friend'},
  {text:'汤圆',cast:'person',personId:'tangyuan',pinyin:'Tāngyuán',meaning:'Tāngyuán, Bāobāo’s friend'}
];
const known={chapters:[{title:'Cast',paragraphs:[cast]}]};
const splitForms=new Set(['我去','小的','那是','不想','大大','狗狗']);
const specialSenses:Record<string,string>={面:'634a51ccf2ad94d4',菜:'718a34ba2f46d0c6'};
function lessonTokens(line:string):Token[]{
  const tokens:Token[]=[];
  for(const token of dictionaryTokens(known,line)){
    if(token.cast||!token.entry){
      if(token.text==='”'&&tokens.length)token.sentence=tokens.at(-1)?.sentence;
      tokens.push(token);
      continue;
    }
    for(const text of splitForms.has(token.text)?Array.from(token.text):[token.text]){
      const selected=text==='叫'&&line.includes('妈妈叫我')?'18b4378ee005c0c5':
        text==='叫'&&/出租车|一，二/.test(line)?'8c266925e3d34dd0':specialSenses[text];
      const sense=selected?catalog.get('word',text)?.senses.find(s=>s.id===selected):catalog.studySense(text);
      if(!sense){tokens.push(token);break;}
      tokens.push({text,entry:text,sentence:token.sentence,sense:sense.id,pinyin:sense.pinyin,
        meaning:selected?sense.meaning:glosses[text]??sense.meaning});
    }
  }
  return tokens;
}
const characters=(s:string)=>s.replaceAll('包包','').replaceAll('汤圆','').match(/\p{Script=Han}/gu)??[];
export function introductions(stories:Manuscript[]){
  const seen=new Set<string>();
  return stories.map(story=>{
    const added=Array.from(new Set(story.chapters.flatMap(c=>characters(c.zh)))).filter(c=>!seen.has(c));
    added.forEach(c=>seen.add(c));
    return added;
  });
}
export const dailyCharacters=introductions(core);
const quiz=(en:string)=>({zh:'',en});
const focusMeanings:Record<string,string>={
  上:'before noon in 上午',下:'after noon in 下午',午:'noon',昨:'yesterday in 昨天',
  京:'capital in 北京 (Beijing)',医:'medicine in 医生 (doctor)',生:'part of 医生 (doctor)',菜:'dish of food'
};
export function tutorialStory(input:Manuscript):Story{
  const {id,title,level,teaser}=input;
  const dialogue=input.type==='dialogue';
  const focus=input.focus?Array.from(input.focus):dailyCharacters[input.day-1];
  const preview={characters:focus.map(text=>{
    const [token]=lessonTokens(text);
    const meaning=text==='叫'&&input.focus?'to call out':focusMeanings[text]??glosses[text]??token.meaning;
    return {text,pinyin:token.pinyin,meaning};
  }),review:[]};
  const story:Story={id,title,preview,storyLevel:level,targetBand:1,difficulty:'easy',questionVersion:'tutorial-1',
    format:dialogue?{type:'dialogue',people:2}:{type:'book',stage:'Children’s book'},
    chapters:input.chapters.map(({zh,en,questions,focus:target,title:heading,evidence})=>{
      const lines=(s:string)=>dialogue?s.split(/(?<=”)\s+(?=“)/u):[s];
      const chinese=lines(zh);
      const paragraphs=chinese.map(lessonTokens);
      const translations=lines(en);
      const present=new Set(characters(zh));
      return {title:heading??title,paragraphs,translations,
        ...(dialogue?{speakers:paragraphs.map((_,n)=>n%2),names:['A','B']}:{}),
        focus:focus.filter(c=>present.has(c)),
        questions:questions.map(({prompt,choices,correct},n)=>{
          const tested=n===0?target:undefined;
          const cue=tested??evidence;
          const paragraph=chinese.findIndex(line=>line.includes(cue));
          const offset=chinese[paragraph].indexOf(cue);
          let end=0;
          const token=paragraphs[paragraph].findIndex(t=>(end+=t.text.length)>offset);
          const source=paragraphs[paragraph][token];
          return {prompt:quiz(prompt),choices:choices.map(quiz),correct,paragraph,token,
            word:tested??source.text,sense:source.sense??0,characters:tested?characters(tested):[],
            comprehensionOnly:!tested};
        })
      };
    })
  };
  story.cover={...coverTemplate(story),teaser,tokens:lessonTokens(teaser)};
  return story;
}

// Core stories are private until an account pins a reading version for its day.
// Extras participate in the ordinary HSK 1 catalog.
export async function installTutorial(client:PoolClient){
  for(const item of [...core,...extras]){
    const story=tutorialStory(item);
    await client.query(`INSERT INTO stories(id,title,content,created_at,archived)
      VALUES($1,$2,$3,0,$4) ON CONFLICT(id) DO UPDATE SET title=excluded.title,content=excluded.content,
      archived=excluded.archived WHERE stories.content IS DISTINCT FROM excluded.content OR stories.archived<>excluded.archived`,
      [story.id,story.title,JSON.stringify(story),core.includes(item)]);
    const art=(theme:string)=>readFileSync(new URL('../data/tutorial/art/'+item.id+'-'+theme+'.webp',import.meta.url));
    await client.query(`INSERT INTO story_art(id,status,image,dark_image) VALUES ($1,'ready',$2,$3)
      ON CONFLICT(id) DO UPDATE SET status='ready',image=excluded.image,dark_image=excluded.dark_image
      WHERE story_art.image IS DISTINCT FROM excluded.image OR story_art.dark_image IS DISTINCT FROM excluded.dark_image`,
      [item.id,art('light'),art('dark')]);
  }
}
