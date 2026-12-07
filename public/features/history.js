import {guestBookmark,guestNotice} from '../guest.js';
import {readingProgress} from '../reading-progress.js';
import {icon} from '../icons.js';
import {coverImage} from './art.js';
import {storiesUrl,storyPage,storyPageSizes,storySearch,storyStatus,storyStatuses} from '../story-search.js';
export function setup(ui) {
  const {el,link,api}=ui;
  const read=story=>'#/read/'+encodeURIComponent(story.id);
  const start=story=>story.hasCover?'#/introduction/'+encodeURIComponent(story.id):read(story);
  function focusPreview(story){
    const strong=(story.focus??[]).filter(entry=>entry.strong && /^\p{Script=Han}$/u.test(entry.text));
    if(!strong.length)return null;
    const preview=el('div',null,'story-focus-preview');
    preview.append(el('small','Strong focus'));
    const characters=el('div',null,'story-focus-characters');
    for(const entry of strong.slice(0,3)){
      const label=el('span');
      const hanzi=el('b',entry.text);
      hanzi.lang='zh-Hans';
      label.append(hanzi,' '+(entry.pinyin??''));
      characters.append(label);
    }
    if(strong.length>3)characters.append(el('span','+'+(strong.length-3)));
    preview.append(characters);
    return preview;
  }
  function metadata(story){
    const difficulty=story.difficulty;
    const level=story.hskLevel?'HSK '+story.hskLevel:null;
    return el('span',[level,difficulty?difficulty[0].toUpperCase()+difficulty.slice(1):'Difficulty unrecorded'].filter(Boolean).join(' · '),'story-metadata');
  }
  function statusBadge(story){
    const state=storyStatus(story);
    const badge=el('span',storyStatuses[state],'gallery-status '+state);
    const symbol=el('span',state==='finished'?'✓':'','gallery-status-icon');
    symbol.setAttribute('aria-hidden','true');badge.prepend(symbol);
    return badge;
  }
  function cardArtwork(story,featured=false){
    const frame=el('span',null,'card-artwork');
    const artClass=featured?'hero-art':'shelf-art';
    let art;
    if(story?.hasCover)art=coverImage(story,artClass);
    else if(story?.id==='tea-shop')art=el('span',null,'tea-art '+artClass);
    else{
      art=el('img',null,artClass);
      art.src='/baobao.png';art.alt='';
    }
    art.setAttribute('aria-hidden','true');
    frame.append(art);
    if(story && !ui.guest)frame.append(statusBadge(story));
    return frame;
  }
  function listing(stories,manage=false) {
    const list=el('ul',null,'story-shelf');
    for(const story of stories) {
      const item=el('li');
      item.dataset.storyId=story.id;
      const href=start(story);
      const cover=cardArtwork(story);
      list.append(item);
      item.className='managed-story';
      const locked=story.fit==='Locked';
      if(locked)item.classList.add('locked-story');
      if(manage && story.fit){
        const badge=el('span',story.fit,'fit-label '+story.fit.toLowerCase());
        if(locked)badge.prepend(icon('lock'));
        cover.append(badge);
      }
      const title=el('h2');
      const storyLink=locked?el('span'):link('',href,'gallery-story-link');
      storyLink.append(el('span',story.title,'shelf-title'));
      title.append(storyLink);
      const copy=el('div',null,'shelf-copy');
      copy.append(title,metadata(story));
      const preview=focusPreview(story);
      if(preview)copy.append(preview);
      item.append(cover,copy);
    }
    if(!stories.length)list.append(el('li',manage?'No stories yet.':'No recommended stories right now.','empty-shelf'));
    return list;
  }
  ui.route('home',async context=>{
    const {root,signal}=context;
    const [{stories,current},progress]=ui.guest?[await api('/api/guest/catalog',undefined,signal),null]:await Promise.all([api('/api/history?home&focus',undefined,signal),api('/api/reading-progress?dashboard',undefined,signal)]);
    if(signal.aborted)return;
    const featured=ui.guest?stories.find(s=>s.hskLevel===2)??stories[0]:current??stories[0];
    const overview=el('div',null,'dashboard-overview');
    const destination=current?read(current):featured?start(featured):'#/stories';
    const hero=link('',destination,'home-hero');
    hero.append(cardArtwork(featured,true));
    const copy=el('div',null,'hero-copy');
    if(current) {
      const titles=el('div');
      titles.append(el('h1',featured.title),metadata(featured));
      copy.append(titles,el('span','Continue reading →','button'));
    }else if(featured){
      copy.append(el('h1',featured.title),metadata(featured),el('span','Start reading →','button'));
    }else{
      copy.append(el('h1','Your next story'),el('span','Browse stories →','button'));
    }
    const preview=featured && focusPreview(featured);
    if(preview)copy.append(preview);
    hero.append(copy);
    overview.append(hero);
    if(!ui.guest){
      const stats=el('div',null,'dashboard-stats');
      const meter=readingProgress(progress.level,undefined,progress,{linkToProgression:true});
      stats.append(el('section',null,'home-week'),meter);
      overview.append(stats);
    }
    const shelf=el('section');
    const bar=el('header',null,'shelf-heading');
    bar.append(el('h2','More stories'),link('See all →','#/stories','text-link'));
    const others=stories.filter(story=>story.id!==featured?.id);
    const more=ui.guest?Array.from({length:6},(_,i)=>others.find(s=>s.hskLevel===i+1)).filter(Boolean):others;
    const list=listing(more);
    if(!ui.guest && more.length<3){
      if(!more.length)list.replaceChildren();
      const tile=el('li',null,'request-stories');
      const button=el('button');
      const labels={requested:'Requested',completed:'Request completed',cancelled:'Request cancelled'};
      function show(status){
        button.textContent=labels[status]??'Request more';
        button.disabled=Boolean(status);
      }
      show(progress.requestStatus);
      button.onclick=async()=>{
        button.disabled=true;
        try{show((await api('/api/story-requests',{},signal)).requestStatus);}
        catch(error){if(!signal.aborted){show(null);ui.notice(error.message);}}
      };
      tile.append(button);list.append(tile);
    }
    shelf.append(bar,list);
    const footer=el('footer',null,'home-footer');
    const links=el('nav');
    links.setAttribute('aria-label','Project links');
    const repo='https://github.com/TimHoogervorst/Dudian';
    links.append(link('GitHub',repo,'text-link'),
      link('AGPL-3.0',repo+'/blob/main/LICENSE','text-link'),
      link('Data credits',repo+'/blob/main/data/NOTICE.md','text-link'),
      link('Give feedback',repo+'/issues','text-link'));
    footer.append(el('small','© Dudian'),links);
    root.append(overview);
    if(ui.guest){
      const previous=stories.find(s=>s.id===guestBookmark()?.id);
      if(previous)root.append(link('Continue reading · '+previous.title,read(previous),'text-link'));
      if(!localStorage.getItem('dudian.guest.dismissed'))root.append(guestNotice());
    }
    root.append(shelf,footer);
  });
  ui.route('stories',async context=>{
    const {root,signal}=context;
    const {stories}=await api(ui.guest?'/api/guest/catalog':'/api/history?focus',undefined,signal);
    if(signal.aborted)return;
    const saved=new URLSearchParams(context.parts[0]);
    const requestedSize=Number(saved.get('size')??localStorage.getItem('storiesPageSize'));
    let size=storyPageSizes.includes(requestedSize)?requestedSize:10;
    const search=storySearch(root,context.parts,()=>renderPage(1),!ui.guest);
    const shelf=el('div');
    const pages=el('nav',null,'lib-pages');
    pages.setAttribute('aria-label','Story pages');
    const sizeLabel=el('label','Per page ');
    const select=el('select');
    for(const n of storyPageSizes)select.append(new Option(String(n),String(n),false,n===size));
    sizeLabel.append(select);
    select.onchange=()=>{
      size=Number(select.value);
      localStorage.setItem('storiesPageSize',select.value);
      renderPage(1);
    };
    function renderPage(requestedPage){
      const filters=search.filters();
      const {items,total,page,pages:pageCount}=storyPage(stories,filters,requestedPage,size);
      history.replaceState(null,'',storiesUrl(filters,page,size));
      search.count.textContent=total+(total===1?' story':' stories');
      const list=listing(items,true);
      if(!total && stories.length)list.firstElementChild.textContent='No stories match these filters.';
      shelf.replaceChildren(list);
      pages.replaceChildren();
      if(page>1)pages.append(link('← Previous',storiesUrl(filters,page-1,size)));
      if(total)pages.append(el('span','Page '+page+' of '+pageCount));
      if(page<pageCount)pages.append(link('Next →',storiesUrl(filters,page+1,size)));
      pages.append(sizeLabel);
    }
    root.append(shelf,pages);
    renderPage(Number(saved.get('page')));
  });
  ui.on('reader-ready',async({story,signal,onLeave})=>{
    if(ui.guest || signal.aborted)return;
    const opened=api('/api/stories/'+encodeURIComponent(story.id)+'/opened',{});
    onLeave(()=>opened);
    await opened;
  });
}
