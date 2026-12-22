import {tutorialAction} from '../tutorial.js';
import {guestBookmark,guestNotice} from '../guest.js';
import {readingProgress} from '../reading-progress.js';
import {icon} from '../icons.js';
import {readingIcon,setupLibraryGuide} from '../library-guide.js';
import {coverImage} from './art.js';
import {storiesUrl,storyPage,storyPageSizes,storySearch,storyStatus,storyStatuses} from '../story-search.js';
export function setup(ui) {
  setupLibraryGuide(ui);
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
    const meta=el('span',[level,difficulty?difficulty[0].toUpperCase()+difficulty.slice(1):'Difficulty unrecorded'].filter(Boolean).join(' · '),'story-metadata');
    meta.append(readingIcon(story.readingType));
    return meta;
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
    else{
      art=el('img',null,artClass);
      if(!featured)art.loading='lazy';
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
      storyLink.append(el('span',story.title,'shelf-title'),metadata(story));
      title.append(storyLink);
      const copy=el('div',null,'shelf-copy');
      copy.append(title);
      const preview=focusPreview(story);
      if(preview)copy.append(preview);
      item.append(cover,copy);
    }
    if(!stories.length)list.append(el('li',manage?'No stories yet.':'No recommended stories right now.','empty-shelf'));
    return list;
  }
  ui.route('home',async context=>{
    const {root,signal}=context;
    const [{stories,current},progress]=ui.guest?[await context.load('/api/guest/catalog'),null]:await Promise.all([ui.tutorial?.dashboard??context.load('/api/history?home&focus'),context.load('/api/reading-progress?dashboard')]);
    if(signal.aborted)return;
    const featured=ui.guest?stories.find(s=>s.hskLevel===2)??stories[0]:current??stories[0];
    const overview=el('div',null,'dashboard-overview');
    const destination=current?read(current):featured?start(featured):'#/stories';
    const action=tutorialAction(ui.tutorial);
    const label=action?.textContent;
    const hero=action??link('',destination,'home-hero');
    if(action){hero.className='home-hero';hero.replaceChildren();}
    hero.append(cardArtwork(featured,true));
    const copy=el('div',null,'hero-copy');
    if(ui.tutorial?.dashboard){
      const s=ui.tutorial;
      const done=s.step==='complete';
      copy.append(el('p','Day '+(s.day??1)+' of 5'+(done?' · Complete':''),'overline'));
    }
    if(current) {
      const titles=el('div');
      titles.append(el('h1',featured.title),metadata(featured));
      copy.append(titles,el('span','Continue reading →','button'));
    }else if(featured){
      copy.append(el('h1',featured.title),metadata(featured),el('span',(label??(featured.finished?'Read again':'Start reading'))+' →','button'));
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
    root.append(overview);
    if(ui.guest){
      const bookmark=el('div');
      context.onShow(()=>{
        bookmark.replaceChildren();
        const saved=guestBookmark();
        const previous=stories.find(s=>s.id===saved?.id);
        if(previous)bookmark.append(link('Continue reading · '+previous.title,read(previous),'text-link'));
        else if(saved?.version)bookmark.append(link('Continue bookmarked story','#/read/'+encodeURIComponent(saved.id),'text-link'));
      });
      root.append(bookmark);
      if(!localStorage.getItem('dudian.guest.dismissed'))root.append(guestNotice());
    }
    root.append(shelf);
  });
  ui.route('stories',async context=>{
    const {root,signal}=context;
    const {stories}=await context.load(ui.guest?'/api/guest/catalog':'/api/history?focus');
    if(signal.aborted)return;
    const saved=new URLSearchParams(context.parts[0]);
    const requestedSize=Number(saved.get('size')??localStorage.getItem('storiesPageSize'));
    let size=storyPageSizes.includes(requestedSize)?requestedSize:10;
    const search=storySearch(root,saved,()=>renderPage(1),!ui.guest,signal);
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
      const {filters}=search;
      const {items,total,page,pages:pageCount}=storyPage(stories,filters,requestedPage,size);
      context.replaceHash(storiesUrl(filters,page,size));
      search.updateCount(total);
      const list=listing(items,true);
      if(!total && stories.length){
        const clear=el('button','Clear all filters');
        clear.onclick=search.clear;
        list.firstElementChild.replaceChildren(el('h2','No stories found'),
          el('p','Try changing your filters to discover more stories.'),clear);
      }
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
}
