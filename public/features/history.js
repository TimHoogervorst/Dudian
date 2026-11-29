import {readingProgress} from '../reading-progress.js';
import {icon} from '../icons.js';
import {coverImage} from './art.js';
import {storiesUrl,storyPage,storyPageSizes,storySearch,storyStatus,storyStatuses} from '../story-search.js';
export function setup(ui) {
  const {el,link,api}=ui;
  const read=story=>'#/read/'+encodeURIComponent(story.id);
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
    if(story)frame.append(statusBadge(story));
    return frame;
  }
  function listing(stories,manage=false) {
    const list=el('ul',null,'story-shelf');
    for(const story of stories) {
      const item=el('li');
      item.dataset.storyId=story.id;
      const href=story.hasCover?'#/introduction/'+encodeURIComponent(story.id):read(story);
      const cover=cardArtwork(story);
      list.append(item);
      if(manage){
        item.className='managed-story';
        const locked=story.fit==='Locked';
        if(locked)item.classList.add('locked-story');
        if(story.fit){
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
        const strong=(story.focus??[]).filter(entry=>entry.strong && /^\p{Script=Han}$/u.test(entry.text));
        if(strong.length){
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
          copy.append(preview);
        }
        item.append(cover,copy);
      }else{
        const a=link('',href,'shelf-item');
        const copy=el('span',null,'shelf-copy');
        copy.append(el('strong',story.title,'shelf-title'),metadata(story));
        a.append(cover,copy);
        item.append(a);
      }
    }
    if(!stories.length)list.append(el('li',manage?'No stories yet.':'No recommended stories right now.','empty-shelf'));
    return list;
  }
  ui.route('home',async context=>{
    const {root,signal}=context;
    const [{stories,current},progress]=await Promise.all([api('/api/history?home',undefined,signal),api('/api/reading-progress',undefined,signal)]);
    if(signal.aborted)return;
    const featured=current??stories[0];
    const overview=el('div',null,'dashboard-overview');
    const hero=el('section',null,'home-hero');
    hero.append(cardArtwork(featured,true));
    const copy=el('div',null,'hero-copy');
    if(current) {
      copy.append(el('p','Chapter '+(featured.chapter+1)+' of '+featured.chapterCount,'overline'));
      const titles=el('div');
      titles.append(el('h2',featured.title),metadata(featured),el('p',featured.chapterTitle,'hero-chapter'));
      const actions=el('div',null,'hero-actions');
      actions.append(link('Continue reading →',read(featured),'button'));
      copy.append(titles,actions);
    }else if(featured){
      const href=featured.hasCover?'#/introduction/'+encodeURIComponent(featured.id):read(featured);
      copy.append(el('h2',featured.title),metadata(featured),link('Start reading →',href,'button'));
    }else{
      copy.append(el('h2','Your next story'),link('Browse stories →','#/stories','button'));
    }
    hero.append(copy);
    const stats=el('div',null,'dashboard-stats');
    stats.append(el('section',null,'home-week'),readingProgress(progress.level,undefined,progress));
    overview.append(hero,stats);
    const shelf=el('section');
    const bar=el('header',null,'shelf-heading');
    bar.append(el('h1','Recommended Stories'),link('See all →','#/stories','text-link'));
    const list=listing(stories);
    shelf.append(bar,list);root.append(overview,shelf);
  });
  ui.route('stories',async context=>{
    const {root,signal}=context;
    const {stories}=await api('/api/history?focus',undefined,signal);
    if(signal.aborted)return;
    const saved=new URLSearchParams(context.parts[0]);
    const requestedSize=Number(saved.get('size')??localStorage.getItem('storiesPageSize'));
    let size=storyPageSizes.includes(requestedSize)?requestedSize:10;
    const search=storySearch(root,context.parts,()=>renderPage(1));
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
    if(signal.aborted)return;
    const opened=api('/api/stories/'+encodeURIComponent(story.id)+'/opened',{});
    onLeave(()=>opened);
    await opened;
  });
}
