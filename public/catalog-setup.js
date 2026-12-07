async function check(){
  try{
    const response=await fetch('/api/catalog-readiness',{cache:'no-store'});
    if(response.ok && (await response.json()).ready){
      if(location.pathname==='/catalog-setup.html')location.replace(location.hash?'/#'+location.hash.slice(1):'/');
      else location.reload();
      return;
    }
  }catch{ /* Keep the waiting page available through a temporary outage. */ }
  setTimeout(check,5000);
}
check();
