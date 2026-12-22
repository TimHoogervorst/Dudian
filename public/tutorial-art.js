// Small reusable drawings, composed in a 100 × 100 coordinate space.
const ink='#55362c',cream='#fff4d7',ginger='#efa550',jade='#579b87',red='#b74938';
const path=(d,fill='none')=>'<path d="'+d+'" fill="'+fill+'"/>';
const oval=(x,y,w,h,fill)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+fill+'"/>';
const circle=(x,y,r,fill)=>oval(x,y,r,r,fill);
const place=(drawing,x,y,size=1)=>'<g transform="translate('+x+' '+y+') scale('+size+')">'+drawing+'</g>';
function pet(cat){
  const ears=cat?path('M15 47L16 9Q33 15 43 31M57 31Q68 15 84 9L86 47',ginger):
    path('M30 22C-8 12 -3 81 20 60M70 22C108 12 103 81 80 60','#9c5935');
  return ears+oval(50,53,38,33,cat?ginger:cream)+
    (cat?path('M42 22l3 9m6-10v12m9-10-3 8M9 55l13 3M5 66l18-2M91 55l-13 3M95 66l-18-2'):
      oval(66,46,13,16,'#d7894f'))+
    oval(32,49,3,5,ink)+oval(68,49,3,5,ink)+oval(50,58,4,2,ink)+
    path('M39 64q6 8 11-2q5 10 11 2')+
    '<g stroke="none">'+oval(28,60,6,3,'#ec8e79')+oval(72,60,6,3,'#ec8e79')+'</g>';
}
const home=path('M19 48H81V89H19Z',cream)+path('M7 47Q28 40 44 14H56Q72 40 93 47L87 53H13Z',red)+
  path('M40 89V72a10 10 0 0 1 20 0V89',jade);
const bowl=path('M12 47H88Q83 76 60 81H40Q17 76 12 47Z',cream)+path('M20 60Q50 68 80 60M40 82v5h20v-5');
const rice=path('M15 46Q13 30 26 29Q30 16 42 21Q54 11 63 23Q80 20 78 35Q86 37 85 46Z','#fffdf4')+
  path('M32 36l3-3m18-4 3 2m10 5 2 3')+bowl;
const water=path('M24 13H76L70 86H30Z','#ecf6f0')+path('M26 39Q38 32 51 39T74 39L70 86H30Z','#76c5da')+
  path('M36 49l2 19','#fff');
const tea=path('M72 46Q103 38 86 65L70 68',cream)+bowl+oval(50,46,37,8,'#aaba61')+path('M38 31q-9-6 0-13m14 13q-9-8 2-19m12 19q8-6 1-13');
const cat=pet(true),dog=pet(false);
const pictures={
  Cat:cat,Dog:dog,Water:water,Tea:tea,Rice:rice,'Cooked rice':rice,
  'Small bowl':place(bowl,23,37,.55),'Large bowl':bowl,'Two equal bowls':place(bowl,0,45,.5)+place(bowl,50,45,.5),
  'Dog drinking':place(dog,0,0,.8)+place(water,52,43,.56),
  'Cat drinking':place(cat,0,0,.8)+place(water,52,43,.56),
  'Dog eating':place(dog,0,0,.8)+place(rice,49,40,.6),
  'Dog at home':home+place(dog,26,47,.48),'Cat at home':home+place(cat,26,47,.48),
  'Dog drinking outside':place(dog,0,0,.8)+place(water,52,43,.56)+path('M4 88h38',jade),
  'The dog':dog,'The cat':cat,House:home
};
const vocabulary={cat:'Cat',dog:'Dog',tea:'Tea',water:'Water',rice:'Rice',home:'House',big:'Large bowl',small:'Small bowl'};
function drawing(body,label,wide=false){
  const span=document.createElement('span');
  span.className=wide?'lesson-scene':'lesson-symbol';
  span.setAttribute('role','img');
  span.setAttribute('aria-label',label);
  // Only static drawing primitives go into the SVG. Labels remain DOM attributes.
  span.innerHTML='<svg aria-hidden="true" viewBox="0 0 '+(wide?'480 180':'100 100')+'" stroke="'+ink+
    '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'+body+'</svg>';
  return span;
}

const friend=(name,x,y,w)=>'<image href="/'+name+'-avatar.webp" x="'+x+'" y="'+y+'" width="'+w+'" height="'+w+'"/>';
Object.assign(pictures,{
  Bāobāo:friend('baobao',0,0,100),Tāngyuán:friend('tangyuan',0,0,100),
  'Both together':friend('baobao',0,23,56)+friend('tangyuan',45,23,56)
});
const bun=friend('baobao',63,34,132),pal=friend('tangyuan',283,34,132);
const basket=path('M17 40C17-4 83-4 83 40M9 41H91L82 81H18Z',ginger)+path('M14 54h72M17 68h66M31 41l3 40M50 41v40M69 41l-3 40');
const curtains=path('M0 0H147Q150 74 75 97L117 180H0ZM480 0H333Q330 74 405 97L363 180H480Z',red);
const scenes=[
  [['Two friends behind a curtain','<g opacity=".43">'+bun+pal+'</g>'+curtains],
   ['Bāobāo and Tāngyuán meet',bun+pal+place(path('M0 20L20 0M30 28L57 23M-7 11L-12-9'),230,47)]],
  [['Ears peek over a wall',place(cat,107,51)+place(dog,267,52)+path('M0 95H480V180H0Z','#f3bc81')+path('M0 103H480M0 142H480M100 103v39M240 103v39M380 103v39M30 142v38M170 142v38M310 142v38')],
   ['The two pets arrive',bun+pal+place(cat,159,93,.83)+place(dog,242,93,.83)]],
  [['A lunch basket',bun+pal+place(basket,172,46,1.35)],
   ['Two cups between friends',bun+pal+place(tea,168,90,.8)+place(water,238,93,.8)],
   ['The pets join the picnic',place(cat,68,31,1.45)+place(dog,272,31,1.45)+place(basket,186,87)]],
  [['Two bowls',place(bowl,89,29,1.5)+place(bowl,277,88,.8)],
   ['A lane of little houses',place(home,20,40,1.2)+place(home,175,10,1.5)+place(home,356,64,.99)],
   ['One big house and one small one',place(home,57,-6,1.85)+place(home,301,60,1.1)],
   ['A tail in the doorway',place(home,142,-25,2.1)+path('M250 151Q306 148 289 112Q284 94 274 108Q289 138 250 137Z',ginger)]]
];
export function scene(day,chapter){
  const [label,body]=scenes[day-1][chapter];
  const sky='<g stroke="none">'+path('M0 0H480V180H0Z','#fbe5be')+circle(351,46,31,'#ee9865')+
    path('M0 91Q78 13 183 94T395 75Q440 59 480 78V180H0Z','#afc8ad')+
    path('M0 115Q116 154 288 112T480 115V180H0Z','#75ac91')+oval(240,166,200,11,'#61947e')+'</g>';
  return drawing(sky+body,label,true);
}
export function illustrateQuestion(prompt,choices,text,labels){
  if(text?.includes('dog picture'))prompt.replaceChildren('Which character matches this picture?',drawing(dog,'Dog'));
  if(text?.includes('larger house'))prompt.append(drawing(place(home,0,48,.48)+place(home,41,21,.78),'Two houses of different sizes'));
  if(!labels.every(label=>Object.hasOwn(pictures,label)))return;
  labels.forEach((label,i)=>choices.children[i].replaceChildren(drawing(pictures[label],label)));
}
export function illustratePractice(controls,session){
  const buttons=controls.querySelectorAll('.practice-options button,.meaning-card');
  const {type,options}=session.exercise;
  if(type==='choice'&&!options.every(m=>vocabulary[m]))return;
  options.forEach((meaning,index)=>{
    const label=vocabulary[meaning];
    if(!label)return;
    buttons[index]?.prepend(drawing(pictures[label],label));
  });
}
