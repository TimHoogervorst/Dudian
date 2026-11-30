import {database} from '../src/postgres/database.ts';
import {LearnerDatabase} from '../src/postgres/learner-database.ts';
import {ReadingStore} from '../src/store.ts';
import {generateDarkArtwork} from '../src/cover-art.ts';

const pool=database();
try {
  const store=new ReadingStore(new LearnerDatabase(pool,'00000000-0000-0000-0000-000000000000',true));
  const stories=await store.db.prepare('SELECT id FROM story_art WHERE image IS NOT NULL AND dark_image IS NULL ORDER BY id').all();
  for(const {id} of stories){
    await generateDarkArtwork(store,id);
    console.log('Processed',id);
  }
  const remaining=await store.db.prepare('SELECT count(*) AS remaining FROM story_art WHERE image IS NOT NULL AND dark_image IS NULL').get();
  console.log('Covers still missing dark artwork:',remaining?.remaining);
  if(remaining?.remaining)process.exitCode=1;
}finally{await pool.end();}
