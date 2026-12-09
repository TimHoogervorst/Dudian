import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { PoolClient } from 'pg';
import { HttpError } from '../store.ts';

const derive = promisify(scrypt);

export function accountName(username: unknown) {
  if (typeof username !== 'string' || !/^[\p{L}\p{N}_-]{1,40}$/u.test(username.trim())) {
    throw new HttpError(400,'Choose a username of 1–40 letters, numbers, underscores, or hyphens.');
  }
  return username.trim();
}

export function accountPassword(password:unknown){
  if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
    throw new HttpError(400,'Choose a password of 8–256 characters.');
  }
  return password;
}

export function accountEmail(value:unknown){
  const email=typeof value==='string'?value.trim():'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+$/.test(email))throw new HttpError(400,'Enter an email address.');
  return email;
}

export async function createAccount(client: PoolClient, name:unknown, address:unknown, password:string|null) {
  const username=accountName(name),email=accountEmail(address);
  const id = randomUUID();
  const hash=password===null?null:await passwordHash(accountPassword(password));
  try{
    await client.query('INSERT INTO accounts (id, username, email, password_hash) VALUES ($1,$2,$3,$4)',[id,username,email,hash]);
  }catch(error){
    if((error as {code?:string}).code==='23505')throw new HttpError(409,'That username or email is already in use.');
    throw error;
  }
  return id;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, digest] = stored.split(':');
  const key = await derive(password, salt, 64) as Buffer;
  return timingSafeEqual(key, Buffer.from(digest, 'hex'));
}

export async function passwordHash(password:string){
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64) as Buffer;
  return salt+':'+key.toString('hex');
}
