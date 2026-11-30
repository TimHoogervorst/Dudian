// Run against a disposable fresh Compose project with READER_URL, ADMIN_URL and ADMIN_PASSWORD.
import assert from 'node:assert/strict';
const reader=process.env.READER_URL,admin=process.env.ADMIN_URL;
if(!reader||!admin||!process.env.ADMIN_PASSWORD)throw Error('Supply disposable reader and admin URLs and an admin password.');
const post=(url,data,headers={})=>fetch(url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)});
async function expect(response,status){
  const res=await response;
  assert.equal(res.status,status,await res.clone().text());return res;
}
const password='rehearsal-password';
const alice=await expect(post(reader+'/api/register',{username:'Alice',password}),200);
const cookie=alice.headers.get('set-cookie').split(';')[0];
const story=reader+'/api/stories/tea-shop';
await expect(post(story+'/position',{chapter:0,paragraph:1},{cookie}),200);
const position=async cookie=>(await (await expect(fetch(story,{headers:{cookie}}),200)).json()).position;
assert.deepEqual(await position(cookie),{chapter:0,paragraph:1});
const {token}=await (await expect(post(admin+'/api/login',{username:'admin',password:process.env.ADMIN_PASSWORD}),200)).json();
const auth={authorization:'Bearer '+token};
await expect(post(admin+'/api/registration',{enabled:false},auth),200);
await expect(post(reader+'/api/register',{username:'Bo',password}),403);
const create=await (await expect(post(admin+'/api/users',{username:'Bo'},auth),200)).json();
const replace=await (await expect(post(admin+'/api/users/setup-link',{username:'Bo'},auth),200)).json();
const setup=link=>new URL(link).hash.slice(1);
assert.equal(new URL(create.setupLink).origin,reader);
await expect(post(reader+'/api/setup',{token:setup(create.setupLink),password}),410);
const credentials={token:setup(replace.setupLink),password};
await expect(post(reader+'/api/setup',credentials,{cookie}),409);
const result=await expect(post(reader+'/api/setup',credentials),200);
const bo=result.headers.get('set-cookie').split(';')[0];
await expect(post(reader+'/api/setup',credentials),410);
await expect(post(story+'/position',{chapter:1,paragraph:0},{cookie:bo}),200);
assert.deepEqual(await position(cookie),{chapter:0,paragraph:1});
assert.equal((await (await fetch(reader+'/api/reader-count')).json()).count,2);
await expect(fetch(admin+'/api/insights',{headers:auth}),200);
await expect(fetch(admin+'/api/users',{headers:auth}),200);
await expect(fetch(story),401);
await expect(post(reader+'/api/logout',{},{cookie:bo}),200);
await expect(post(story+'/position',{chapter:0,paragraph:0},{cookie:bo}),401);
console.log('Fresh installation, isolated bookmarks, closed registration, replacement links and logout passed.');
