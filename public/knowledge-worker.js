// Deck dependencies and SQLite run only in this disposable worker.
importScripts('/anki/zip.js','/anki/zstd.js');
onmessage = async ({data:file}) => {
  let recognized=false;
  try {
    const {readAnkiBytes} = await import('./knowledge-anki.js');
    const limit = 128 * 1024 * 1024;
    const archive=new Uint8Array(await file.arrayBuffer());
    let files;
    try {
      files = fflate.unzipSync(archive, {filter(entry) {
        if (!['collection.anki2','collection.anki21','collection.anki21b'].includes(entry.name)) return false;
        if (!recognized) postMessage({recognized:true});
        recognized=true;
        if (entry.originalSize > limit) throw Object.assign(Error('Export a smaller deck without media.'),{reason:'too_large'});
        return true;
      }});
    } catch(error) {
      if(!recognized && !error.reason)error.reason='invalid_archive';
      throw error;
    }
    let bytes = files['collection.anki21'] ?? files['collection.anki2'];
    if (files['collection.anki21b']) {
      const chunks = [];
      let size = 0;
      const decoder = new fzstd.Decompress(chunk => {
        size += chunk.length;
        if (size > limit) throw Object.assign(Error('Export a smaller deck without media.'),{reason:'too_large'});
        chunks.push(chunk);
      });
      decoder.push(files['collection.anki21b'],true);
      bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
    }
    if (!bytes) throw Object.assign(Error('No Anki collection found in this package.'),{reason:'no_anki_collection'});
    const {default:init} = await import('/anki/sql.js');
    const {DOMParser} = await import('/anki/dom.js');
    postMessage({result:readAnkiBytes(await init(),bytes,new DOMParser())});
  } catch (error) {
    postMessage({reason:error.reason ?? 'failed',error:'Unable to read this Anki deck. '+error.message});
  }
};
