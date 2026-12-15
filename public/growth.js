export const stages={
  gray:['Unseen','You have no score for this entry yet.','M4 21Q11 16 15 3M10 15L5 9m8 0 7-3'],
  red:['Struggling','This entry needs extra attention.','M7 21Q6 0 16 6l1 2M7 16Q2 14 2 10Q7 11 7 16Z','M17 8q-5 4-2 8l2-2 2 2q3-5-2-8Z'],
  yellow:['Learning','You’re getting familiar with this entry.','M12 21V11M12 18Q3 18 3 11Q10 11 12 18Zm0 1q2-7 9-7-1 7-9 7Z','M12 2q-8 7 0 10 8-3 0-10Z'],
  green:['Strong','You recognise this entry reliably.','M12 22v-6m0 5q2-5 8-4-2 4-8 4ZM6 7Q5 1 12 6q7-5 6 1M12 16Q2 16 2 6q7 1 10 7 3-6 10-7 0 10-10 10Z'],
  gold:['Perfect','You’ve reached the top of the scale.']
};

export function growthIcon(color){
  const ns='http://www.w3.org/2000/svg';
  function shape(tag,attributes){
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);
    return node;
  }
  const svg=shape('svg',{viewBox:'0 0 24 24',class:'ui-icon growth-icon lib-'+color,'aria-hidden':'true'});
  const [,,line,fill]=stages[color];
  if(line)svg.append(shape('path',{d:line}));
  if(fill)svg.append(shape('path',{d:fill,fill:'currentColor'}));
  if(color==='gold'){
    for(let i=0;i<5;i++)svg.append(shape('circle',{cx:12,cy:6,r:4.65,transform:'rotate('+i*72+' 12 12)',fill:'currentColor',stroke:'none'}));
    svg.append(shape('circle',{cx:12,cy:12,r:2.4,fill:'#fff3cd',stroke:'none'}));
  }
  return svg;
}
