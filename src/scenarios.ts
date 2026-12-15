import {randomInt} from 'node:crypto';
import {HttpError} from './store.ts';

export const scenarioSubjects = [
  {
    en:"Breakfast shopping", zh:"早餐购物", level:2.5, characters:"鸡蛋牛奶商店价钱",
    outline:"A breakfast list sets quantities. A shelf label gives the pack size. Check the receipt against what the family needs."
  },
  {
    en:"School pickup", zh:"学校接人", level:2.5, characters:"放学校门家长接孩子",
    outline:"A family note names the child. A school notice changes the pickup gate. A sign at that gate gives the meeting point for the child’s class."
  },
  {
    en:"Family train trip", zh:"家庭火车旅行", level:2.5, characters:"火车票站上时间",
    outline:"A ticket gives the departure. A station board changes the platform. A carriage sign shows where the family should wait."
  },
  {
    en:"Library return", zh:"图书归还", level:2.5, characters:"借书还日期图馆",
    outline:"A reminder identifies the book due. A door notice redirects returns. The return-box label says which items it accepts."
  },
  {
    en:"Restaurant booking", zh:"餐厅订位", level:2.9, characters:"订桌人数菜单晚餐",
    outline:"A family note sets the party size. A booking slip gives the time. A door sign directs reserved parties to the right room."
  },
  {
    en:"Community dinner", zh:"社区聚餐", level:2.9, characters:"邻居活动室厨房报名",
    outline:"An invitation gives the headcount. A kitchen note assigns a dish. A delivery sign identifies where to leave it before dinner."
  },
  {
    en:"Potato pancakes", zh:"土豆饼", level:2.9, characters:"土豆煎饼面粉",
    outline:"A recipe determines the shopping quantity. A closure changes the route to market. A kitchen note reserves a portion for Grandpa."
  },
  {
    en:"Street detour", zh:"道路绕行", level:2.9, characters:"施工封路口绕行",
    outline:"An appointment card sets a destination. A closure notice redirects walkers. A temporary sign identifies the final turn."
  },
  {
    en:"Apartment water outage", zh:"小区停水", level:3.0, characters:"停水住户楼龙头",
    outline:"An outage notice names the affected floors. A lobby sheet lists collection times. A sign at collection states how much each household can take."
  },
  {
    en:"Clinic appointment", zh:"门诊预约", level:3.0, characters:"预约门诊挂号楼层",
    outline:"A confirmation gives the department. A lobby notice moves registration. The queue slip directs the learner to the waiting area."
  },
  {
    en:"Pharmacy pickup", zh:"药店取药", level:3.0, characters:"药店处方取师",
    outline:"A pickup slip gives the order number. A counter sign directs prepaid orders. A collection note identifies the item still awaiting pickup."
  },
  {
    en:"Museum visit", zh:"参观博物馆", level:3.0, characters:"门票展览入口开放",
    outline:"A ticket gives the entry time. A gallery notice announces a closure. A revised schedule identifies the next available tour."
  },
  {
    en:"Waste collection", zh:"垃圾收集", level:3.5, characters:"垃圾分类投放回收",
    outline:"A collection calendar sets the day. A sorting guide identifies the bin. A gate notice moves that day’s collection point."
  },
  {
    en:"Building repair", zh:"房屋报修", level:3.5, characters:"报修漏水维上门",
    outline:"A household note reports a leak. A repair slip gives the visit window. A technician’s note identifies the follow-up appointment."
  },
  {
    en:"Community volunteering", zh:"社区志愿服务", level:3.5, characters:"志愿者报名集合分组",
    outline:"A signup sheet assigns a shift. A team list gives the meeting point. A duty card identifies the supplies to collect."
  },
  {
    en:"Recycling bulky furniture", zh:"大件家具回收", level:3.5, characters:"旧家具预约搬运回收",
    outline:"A booking slip names the accepted item. A building notice gives the freight-lift window. A collection label gives the drop-off point."
  },
  {
    en:"Lost property", zh:"失物招领", level:4.0, characters:"失物招领取服务台",
    outline:"A lost-property notice describes a bag. A counter list distinguishes similar items. A claim slip specifies the proof needed for collection."
  },
  {
    en:"Rent and utilities", zh:"房租水电", level:4.0, characters:"房租水费电缴",
    outline:"A bill separates rent and water charges. A receipt shows the rent already paid. A payment notice gives the deadline for the outstanding charge."
  },
  {
    en:"Residence registration", zh:"居住登记", level:4.0, characters:"居住登记证件地址",
    outline:"An appointment card gives the office. A checklist identifies a missing copy. An office sign says where to make the copy before returning."
  },
  {
    en:"Supermarket refund", zh:"超市退款", level:4.0, characters:"小票退款商品服务台",
    outline:"A receipt dates the purchase. A returns notice gives the exchange window. A counter slip identifies where to take the item."
  },
  {
    en:"Parcel pickup", zh:"快递取件", level:4.5, characters:"快递取件码柜子包裹",
    outline:"A pickup notice gives the code. A locker sign redirects oversized parcels. A counter slip gives the collection window."
  },
  {
    en:"Bike hire", zh:"租自行车", level:4.5, characters:"租车押金还锁",
    outline:"A hire slip gives the return deadline. A dock notice closes the planned return point. A map legend identifies the nearest eligible dock."
  },
  {
    en:"Hospital examination visit", zh:"医院检查", level:4.5, characters:"检查报到候诊取告",
    outline:"A booking sheet sets the check-in time. A queue slip identifies the examination room. A collection slip says when and where to collect the report."
  },
  {
    en:"Fire drill", zh:"消防演习", level:4.5, characters:"消防演习疏散出口",
    outline:"A drill notice gives the start time. A floor sign assigns an exit. An assembly list identifies where the learner’s group checks in."
  }
];

export const scenarioFonts=['Long Cang','Zhi Mang Xing','Ma Shan Zheng'] as const;
const wear={
  recipe:['ring','splash','grease','droplets','fold','fingerprint','ink','corner'],
  letter:['fold','ink','scratches','corner','fingerprint','droplets','wrinkle'],
  note:['ink','scratches','torn','corner','splash','droplets','fold','fingerprint'],
  slip:['wrinkle','fold','fingerprint','corner','faded','torn','droplets'],
  notice:['residue','pinhole','faded','torn','wrinkle','droplets','fold']
} as const;
type Mark=typeof wear[keyof typeof wear][number]|'water'|'tape';
type PaperMark={mark:Mark;x:number;y:number;scale:number;rotation:number;intensity:number};
// Published documents can still carry a single mark directly on the paper.
export type ScenarioPaper=PaperMark|{marks:PaperMark[]};

function documentPaper(layout:ScenarioScene['layout']):ScenarioPaper{
  const choices:Mark[]=[...wear[layout]];
  const marks:PaperMark[]=[];
  const count=randomInt(10)===0?1:randomInt(2,6);
  const corners=[0,1,2,3];
  for(let i=0;i<count;i++){
    const [mark]=choices.splice(randomInt(choices.length),1);
    const corner=corners.length?corners.splice(randomInt(corners.length),1)[0]:randomInt(4);
    const side=corner%2===0;
    const inset=randomInt(6,23);
    const top=randomInt(6,30);
    const layer={mark,x:side?inset:100-inset,y:corner<2?top:100-top,
      scale:randomInt(19,38),rotation:randomInt(-21,22),intensity:randomInt(14,26)};
    if(mark==='ring')Object.assign(layer,{scale:randomInt(34,50),intensity:65});
    if(mark==='fold'||mark==='wrinkle')Object.assign(layer,{x:50,y:randomInt(32,69),scale:115});
    if(mark==='pinhole')Object.assign(layer,{y:4,scale:3});
    if(mark==='residue')Object.assign(layer,{y:5,rotation:randomInt(-7,8)});
    if(mark==='corner')Object.assign(layer,{x:0,y:0,scale:randomInt(6,11),rotation:0,intensity:85});
    if(mark==='faded')Object.assign(layer,{x:side?0:100,y:50,rotation:0});
    if(count===1)layer.intensity=8;
    marks.push(layer);
  }
  return {marks};
}

export const sectionRoles=['heading','greeting','body','signature','ingredients','step','field','issuer','date','notice'] as const;
export interface ScenarioScene {
  layout:'note'|'letter'|'recipe'|'notice'|'slip'; situation:string; purpose:string; writer:string; handwritten:boolean; decision:string; facts:string;
}
export function validDocumentSections(layout:ScenarioScene['layout'],roles:unknown,count:number){
  if(!Array.isArray(roles)||roles.length!==count||!roles.every(role=>sectionRoles.includes(role)))return false;
  const hasInOrder=(first:string,last:string)=>roles.includes(first) && roles.indexOf(last)>roles.lastIndexOf(first);
  if(layout==='recipe')return hasInOrder('ingredients','step');
  if(layout==='letter')return hasInOrder('greeting','body') && hasInOrder('body','signature');
  return roles.some(role=>['body','notice','field','step'].includes(role));
}

export interface ScenarioOutline {goal:string; scenes:ScenarioScene[]}
export function usesHandwriting(scene:ScenarioScene){
  return scene.handwritten || ['note','letter','recipe'].includes(scene.layout);
}

// Older stories stored the layout in the outline and sometimes omitted the hand on notes.
export function prepareScenarioPaper(story:import('./store.ts').Story){
  const {format,scenarioOutline}=story;
  if(format?.type!=='scenario'||!scenarioOutline)return;
  const hands=new Map<string,string>();
  for(const {paper} of story.chapters)if(paper?.font)hands.set(paper.writer,paper.font);
  for(const [index,chapter] of story.chapters.entries()){
    const scene=scenarioOutline.scenes[index],paper=chapter.paper;
    if(!scene||!paper)continue;
    paper.layout=scene.layout;
    if(!usesHandwriting(scene)||paper.font)continue;
    const hand=hands.get(scene.writer)??format.fonts.find(font=>![...hands.values()].includes(font))??format.fonts[hands.size%format.fonts.length];
    hands.set(scene.writer,hand);
    paper.font=hand;
  }
}
function parseOutline(raw:string,count:number):ScenarioOutline{
  let value;
  try{value=JSON.parse(raw);}catch{throw Error('Return a JSON object without surrounding text.');}
  const short=(s:unknown):s is string=>typeof s==='string' && s.trim().length>0 && s.length<=1000;
  if(!short(value?.goal))throw Error('goal must be a nonempty string of at most 1000 characters.');
  if(!Array.isArray(value.scenes)||value.scenes.length!==count)throw Error('scenes must contain exactly '+count+' documents.');
  for(const [index,scene] of value.scenes.entries()){
    const path='scenes['+index+']';
    if(!['note','letter','recipe','notice','slip'].includes(scene?.layout))throw Error(path+'.layout must be note, letter, recipe, notice or slip.');
    if(typeof scene.handwritten!=='boolean')throw Error(path+'.handwritten must be a boolean.');
    if(Array.isArray(scene.facts) && scene.facts.every(short))scene.facts=scene.facts.map((fact:string)=>fact.trim()).join('\n');
    for(const field of ['situation','purpose','writer','decision','facts']){
      if(!short(scene[field]))throw Error(path+'.'+field+' must contain nonempty text of at most 1000 characters.');
    }
    if(Array.from(new Intl.Segmenter('en',{granularity:'sentence'}).segment(scene.situation)).length<2)
      throw Error(path+'.situation needs at least two sentences. Describe what you are doing and why you pick up this document.');
  }
  return value;
}
export async function planScenario(format:ReturnType<typeof scenarioFormat>,write:(prompt:string)=>Promise<string>,names:string[]=[]):Promise<ScenarioOutline>{
  const count=format.papers.length;
  const prompt='Plan one coherent everyday Mandarin reading errand. Subject: '+format.subject.en+
    '. Minimum level for this subject: '+format.subject.level+'. Selected story level: '+format.level+'. Choose facts expressible using simple everyday words at this level. Example: '+format.subject.outline+'. Adapt it to exactly '+count+' document(s). '+
    'Return JSON {goal,scenes:[{layout,situation,purpose,writer,handwritten,decision,facts}]}. Choose layout from note, letter, recipe, notice, slip. Use short English strings and a boolean for handwritten. '+
    'Write situation as a short scene in second-person English, about 2–4 sentences. Place the learner in a specific moment: what you are doing, why it matters and how this paper comes into your hands. Carry the last action forward when appropriate. Keep the answer in the Chinese document. '+
    'For example: You are halfway to the library when you remember the other book in your bag. With just a few minutes before closing, you unfold the reminder to see which book needs to go back today. '+
    'Put concrete times, quantities and shared facts in facts as a string or list of short strings (1000 characters total). Notes, personal letters and recipe cards use handwriting; official printed announcements and forms use notice or slip. '+
    (names.length?'When the errand needs a personal name, choose only from '+names.join(', ')+'. Use the same name for that person in every scene and fact. Otherwise use a role or relationship. ':'Identify people by role or relationship. ')+
    'Reuse a writer identifier when the same person writes again. Each document should change what the reader does next.';
  let correction='';
  for(let attempt=0;attempt<3;attempt++){
    const raw=await write(correction?prompt+'\nCorrection needed: '+correction:prompt);
    try{
      const outline=parseOutline(raw,count);
      format.papers=outline.scenes.map(scene=>documentPaper(scene.layout));
      return outline;
    }catch(error){correction=(error as Error).message;}
  }
  throw Error('Could not plan a complete Scenario errand. '+correction);
}

export function scenarioFormat(level:number,count:number,subjectId?:string){
  const pool=scenarioSubjects.filter(s=>s.level<=level);
  if(!pool.length)throw new HttpError(400,'Scenarios are available from story level 2.5.');
  const subject=subjectId?pool.find(s=>s.zh===subjectId):pool[randomInt(pool.length)];
  if(!subject)throw new HttpError(400,'Choose a Scenario subject available at this story level.');
  const first=randomInt(scenarioFonts.length);
  return {type:'scenario' as const,level,subject,fonts:scenarioFonts.map((_,i)=>scenarioFonts[(i+first)%scenarioFonts.length]),
    papers:Array.from({length:count},():ScenarioPaper=>({marks:[]}))};
}
