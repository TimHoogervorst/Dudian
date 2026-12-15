import type {Story} from './store.ts';

const coverStyle=[
  'Draw the scene in Chinese brush ink and colored pencil on textured midnight-indigo paper.',
  'Shape expressive contours with brush pressure: begin with a fine line, press into a broad stroke, then lift into a broken, dry-brush tip.',
  'Build the light with short, visible pencil strokes and let the indigo paper show through the shadows. Light the scene for the time of day in the passage.',
  'Reserve the warmest colors for faces, hands, and objects that carry the action.'
].join(' ');

export function withCoverStyle(scene:string){
  return scene.endsWith(coverStyle)?scene:scene+'\n'+coverStyle;
}

export function coverTemplate({format,title,chapters}:Pick<Story,'format'|'title'|'chapters'>){
  // Stories created before reading types were introduced were Bāobāo children's books.
  const reference=!format || (format.type==='book' && format.stage==='Children’s book');
  const firstChapter=chapters[0];
  let passage=firstChapter.paragraphs;
  let direction:string;
  if(reference){
    direction='Compose a children’s picture-book scene around the action in the passage. Match 包包’s proportions and silhouette in the supplied reference: cream pleated bun, rosy cheeks, tiny limbs and green crossbody satchel.';
    const scene=chapters.flatMap(chapter=>chapter.paragraphs).find(tokens=>tokens.some(token=>token.cast==='baobao'));
    if(scene)passage=[scene];
  }else if(format.type==='scenario'){
    direction='Illustrate the first document in its everyday setting. When people carry the action, show them with natural proportions and expressive gestures. For a practical task, focus on the hands or objects doing the work.';
  }else if(format.type==='dialogue'){
    direction='Frame a candid scene from the learner’s point of view. When the exchange turns on someone’s reaction, show naturally proportioned people and their expressions and gestures. When it turns on a place or object, bring that subject into focus.';
  }else{
    direction=format.stage==='Baby book'?'Illustrate one clear action in simple shapes.':
      'Compose a richly detailed narrative scene.';
  }
  const prompt=[direction,'Reading: '+title,'Use the passage below to choose the subject, action and setting. No lettering.',
    ...passage.map(tokens=>tokens.map(token=>token.text).join(''))].join('\n');
  return {reference,prompt:withCoverStyle(prompt)};
}
