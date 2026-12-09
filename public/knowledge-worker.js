// Deck dependencies and SQLite run only in this disposable worker.
importScripts('/anki/zip.js','/anki/zstd.js');
onmessage = async ({data:file}) => {
  try {
    const {readAnkiBytes} = await import('./knowledge-anki.js');
    const limit = 128 * 1024 * 1024;
    const files = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()), {filter(entry) {
      if (!['collection.anki2','collection.anki21','collection.anki21b'].includes(entry.name)) return false;
      if (entry.originalSize > limit) throw Error('Export a smaller deck without media.');
      return true;
    }});
    let bytes = files['collection.anki21'] ?? files['collection.anki2'];
    if (files['collection.anki21b']) {
      const chunks = [];
      let size = 0;
      const decoder = new fzstd.Decompress(chunk => {
        size += chunk.length;
        if (size > limit) throw Error('Export a smaller deck without media.');
        chunks.push(chunk);
      });
      decoder.push(files['collection.anki21b'],true);
      bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
    }
    if (!bytes) throw Error('No Anki collection found in this package.');
    const {default:init} = await import('/anki/sql.js');
    postMessage({result:readAnkiBytes(await init(),bytes)});
  } catch (error) {
    postMessage({error:'Unable to read this Anki deck. '+error.message});
  }
};
