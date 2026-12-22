import { coverTemplate,withCoverStyle } from './cover-template.ts';
import { LearnerDatabase } from './postgres/learner-database.ts';
import {assignStoryLevel,prepareCover,vocabularyCounts} from './catalog-metadata.ts';
import type { Difficulty } from './story-plan.ts';
import {bandAt,learnerStep} from './story-fit.ts';
import {hskReadingProgress} from './strength.ts';
import {prepareScenarioPaper,type ScenarioScene} from './scenarios.ts';

export interface Token { text: string; pinyin?: string; meaning?: string; entry?: string; sense?: string | number; sentence?: number; generalMeaning?:boolean; personId?:string; cast?:'baobao'|'person' }
export interface QuizText { zh:string; words?:string[]; en:string }
export interface ChapterQuestion {
  comprehensionOnly?:boolean;
  template?:import('./question-language.ts').QuestionTemplate;
  reviewRound?:number; sourceChapter?:number;
  prompt:QuizText; choices:QuizText[]; correct:number; paragraph:number; token:number;
  word:string; sense:string|number; characters:string[];
}
export interface PreviewItem {generalMeaning?:boolean;text:string;pinyin?:string;meaning?:string;example?:string}
export interface Story {
  version?:number;
  questionVersion?:string; reviewVersion?:string; reviewTeachingCharacters?:string[];
 storyLevel?:number; targetBand?:number; format?:import('./reading-types.ts').ReadingFormat; id: string; title: string; difficulty?:Difficulty; preview?:{wordReview?:PreviewItem[];characters:PreviewItem[];reviewCharacters?:string[]; words?:PreviewItem[];review:PreviewItem[];compound?:PreviewItem}; cover?:{reference?:boolean;teaser:string;prompt:string;tokens?:Token[]}; scenarioOutline?:import('./scenarios.ts').ScenarioOutline;
 chapters: { situation?:string; paper?:(import('./scenarios.ts').ScenarioPaper & {layout?:ScenarioScene['layout'];font?:string;writer:string;purpose:string}); focus?:string[]; speakers?:number[];names?:string[];sections?:string[]; title: string; paragraphs: Token[][]; translations?:(string|null)[]; questions?:ChapterQuestion[] }[] }
export interface Position { chapter: number; paragraph: number }
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export class ReadingStore {
  readonly db: LearnerDatabase;
  constructor(db: LearnerDatabase) { this.db = db; }
  async saveStory(story: Story) {
    assignStoryLevel(story);
    prepareCover(story);
    return this.db.transaction(async()=>{
      await this.db.prepare('INSERT INTO stories VALUES($1,$2,$3,$4)').run(story.id,story.title,JSON.stringify(story),Date.now());
      if(story.targetBand===undefined)
        await this.db.prepare('INSERT INTO story_levels(id,counts) VALUES($1,$2)').run(story.id,JSON.stringify(vocabularyCounts(story)));
      return story;
    });
  }
  async startReading(id:string){
    return this.db.transaction(async()=>{
      await this.db.prepare(`INSERT INTO reading_versions(story_id,version)
        SELECT id,publication FROM stories WHERE id=$1 AND NOT archived ON CONFLICT DO NOTHING`).run(id);
      return this.story(id);
    });
  }
  async story(id: string): Promise<Story> {
    const row = await this.db.prepare(`SELECT coalesce(v.content,s.content) content,coalesce(r.version,s.publication) AS version
      FROM stories s LEFT JOIN reading_versions r ON r.story_id=s.id
      LEFT JOIN story_versions v ON v.id=s.id AND v.version=r.version AND r.version<>s.publication
      WHERE s.id=$1 AND (NOT s.archived OR r.story_id IS NOT NULL)`).get(id);
    if (!row) throw new HttpError(404, 'Story not found.');
    const story:Story=JSON.parse(String(row.content));
    story.version=Number(row.version);
    prepareScenarioPaper(story);
    const band=bandAt(Math.round((story.storyLevel??0)*10));
    if(!this.db.catalogWriter && band>1 && band>bandAt(learnerStep(await hskReadingProgress(this.db))))
      throw new HttpError(403,'This story is locked at your current HSK level.');
    if(story.format && story.cover)Object.assign(story.cover,coverTemplate(story));
    else if(story.cover)story.cover.prompt=withCoverStyle(story.cover.prompt);
    return story;
  }
  async stories() {
    return await this.db.prepare('SELECT id,title,created_at FROM stories WHERE NOT archived ORDER BY created_at DESC,id').all();
  }
  async position(id: string): Promise<Position> {
    const row = await this.db.prepare('SELECT chapter,paragraph FROM positions WHERE story_id=$1').get(id);
    return row ? { chapter:Number(row.chapter), paragraph:Number(row.paragraph) } : {chapter:0,paragraph:0};
  }
  async move(id: string, chapter: number, paragraph: number) {
    const story = await this.story(id);
    if (!Number.isInteger(chapter) || !Number.isInteger(paragraph) || !story.chapters[chapter]?.paragraphs[paragraph]) {
      throw new HttpError(400, 'Choose a paragraph in this story.');
    }
    await this.db.prepare(`INSERT INTO positions(story_id,chapter,paragraph,updated_at) VALUES($1,$2,$3,$4)
      ON CONFLICT(account_id,story_id) DO UPDATE SET chapter=excluded.chapter, paragraph=excluded.paragraph, updated_at=excluded.updated_at`).run(id,chapter,paragraph,Date.now());
    return {chapter, paragraph};
  }
}
