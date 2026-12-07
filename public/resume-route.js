// Older clients stored either a fragment or the same route without its leading #.
export function storyFragment(value){
  if(typeof value!=='string')return '';
  const match=/^#?\/(read|introduction)\/([^/?#]+)(?:\/.*)?$/u.exec(value);
  if(!match)return '';
  try{
    const id=encodeURIComponent(decodeURIComponent(match[2]));
    return '#/'+match[1]+'/'+id;
  }catch{return '';}
}
