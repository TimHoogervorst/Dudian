import {api} from './ui.js';

const token=location.hash.slice(1);
const message=document.querySelector('#message');
const form=document.querySelector('#setup');
const signout=document.querySelector('#signout');
async function identify(){
  const {username,signedInAs}=await api('/api/setup-info',{token});
  message.textContent=signedInAs
    ? 'You are signed in as '+signedInAs+'. Sign out to set up '+username+'?s account.'
    : 'Choose a password for '+username+'.';
  signout.hidden=!signedInAs;
  form.hidden=Boolean(signedInAs);
}
signout.onclick=async()=>{
  signout.disabled=true;
  try{await api('/api/logout',{});sessionStorage.removeItem('dudian.reader');await identify();}
  catch(error){message.textContent=error.message;}
  finally{signout.disabled=false;}
};
form.onsubmit=async event=>{
  event.preventDefault();
  if(form.elements.confirmation.value!==form.elements.password.value){
    message.textContent='The passwords don’t match. Enter your password again.';
    form.elements.confirmation.focus();return;
  }
  const button=form.querySelector('button');
  button.disabled=true;
  try{
    const account=await api('/api/setup',{token,password:form.elements.password.value});
    window.applyReaderAppearance(account.appearance);
    sessionStorage.removeItem('dudian.resume.user');
    sessionStorage.removeItem('dudian.resume.route');
    location.replace('/');
  }catch(error){message.textContent=error.message;button.disabled=false;}
};
identify().catch(error=>{message.textContent=error.message;});
