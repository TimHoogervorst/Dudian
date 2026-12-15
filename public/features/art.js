import {api,el,link,ui} from '../ui.js';

const portrait='/api/cast/baobao/portrait';
const endpoint=id=>(ui.guest?'/api/guest/stories/':'/api/stories/')+encodeURIComponent(id)+'/art';
export function coverImage(story,className='') {
  const img=el('img',null,'story-illustration '+className);
  img.decoding='async';
  if(className==='shelf-art')img.loading='lazy';
  img.alt='Cover for '+story.title;
  const dark=document.documentElement.dataset.appearance==='dark';
  const query=(dark?'?appearance=dark':'?appearance=light')+(story.version?'&version='+story.version:'')+(story.artRevision?'&art='+encodeURIComponent(story.artRevision):'');
  img.src=endpoint(story.id)+'/image'+query;
  if(story.artStatus==='drawing'||(dark && story.drawingDark)){
    async function check(){
      if(!img.isConnected)return;
      try{
        const state=await api(endpoint(story.id)+'/status'+query);
        if(state.status==='drawing')setTimeout(check,2500);
        else if(state.status==='ready'||state.status==='imported')img.src=endpoint(story.id)+'/image'+query+'&v='+Date.now();
      }catch{if(img.isConnected)setTimeout(check,5000);}
    }
    setTimeout(check,2500);
  }
  return img;
}
export function showCover({root},story,article) {
  root.append(coverImage(story,'cover-scene'),article);
}
export function setup(ui){
  ui.route('cast',({root})=>{
    const img=el('img',null,'cast-portrait');img.src=ui.guest?'/baobao.png':portrait;img.alt='包包 with a green crossbody satchel';
    root.append(link('← Dictionary','#/library','text-link'),el('h1','Meet the cast'),img,el('h2','包包 · Bāobāo'),
      el('p','Our little steamed-bun friend carries a green satchel and finds adventures in everyday life.'));
  });
}
