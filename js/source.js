/* Recall — file sources.
 * A "source" is { kind, label, entries:[{ path, size, text(), stream(), blob() }] } and can come from
 *   - a .zip file (read in place with random access; nothing is extracted to disk or uploaded)
 *   - an extracted folder (file picker or drag & drop)
 *   - an in-memory map of path -> text (demo data)
 */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const SRC = (DR.source = {});

  function normPath(p) { return String(p).replace(/\\/g, '/').replace(/^\/+/, ''); }

  async function view(blob, start, end) {
    return new DataView(await blob.slice(start, end).arrayBuffer());
  }
  function u64(dv, off) { return Number(dv.getBigUint64(off, true)); }

  /* ------------------------------------------------------------------ zip */
  const SIG_EOCD = 0x06054b50, SIG_Z64_LOC = 0x07064b50, SIG_Z64_EOCD = 0x06064b50, SIG_CEN = 0x02014b50, SIG_LOC = 0x04034b50;
  const BAD_ZIP = 'This file could not be read as a zip archive. If it is damaged or split into parts, extract it and choose the extracted folder instead.';

  SRC.fromZip = async function (file) {
    const size = file.size;
    if (size < 22) throw new Error(BAD_ZIP);
    const tailLen = Math.min(size, 65536 + 22 + 20 + 64);
    const tail = await view(file, size - tailLen, size);
    let eocd = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) {
      if (tail.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(BAD_ZIP);
    let total = tail.getUint16(eocd + 10, true);
    let cdSize = tail.getUint32(eocd + 12, true);
    let cdOffset = tail.getUint32(eocd + 16, true);
    if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      const loc = eocd - 20;
      if (loc < 0 || tail.getUint32(loc, true) !== SIG_Z64_LOC) throw new Error(BAD_ZIP);
      const z64Off = u64(tail, loc + 8);
      const z = await view(file, z64Off, z64Off + 56);
      if (z.byteLength < 56 || z.getUint32(0, true) !== SIG_Z64_EOCD) throw new Error(BAD_ZIP);
      total = u64(z, 32);
      cdSize = u64(z, 40);
      cdOffset = u64(z, 48);
    }
    if (cdOffset + cdSize > size) throw new Error(BAD_ZIP);
    const cd = await view(file, cdOffset, cdOffset + cdSize);
    const dec = new TextDecoder('utf-8');
    const entries = [];
    let p = 0;
    while (p + 46 <= cd.byteLength) {
      if (cd.getUint32(p, true) !== SIG_CEN) break;
      const flags = cd.getUint16(p + 8, true);
      const method = cd.getUint16(p + 10, true);
      let compSize = cd.getUint32(p + 20, true);
      let uncompSize = cd.getUint32(p + 24, true);
      const nameLen = cd.getUint16(p + 28, true);
      const extraLen = cd.getUint16(p + 30, true);
      const commentLen = cd.getUint16(p + 32, true);
      let localOff = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
      let q = p + 46 + nameLen;
      const extraEnd = q + extraLen;
      while (q + 4 <= extraEnd) {
        const id = cd.getUint16(q, true);
        const len = cd.getUint16(q + 2, true);
        if (id === 0x0001) {
          let r = q + 4;
          const lim = Math.min(extraEnd, q + 4 + len);
          if (uncompSize === 0xffffffff && r + 8 <= lim) { uncompSize = u64(cd, r); r += 8; }
          if (compSize === 0xffffffff && r + 8 <= lim) { compSize = u64(cd, r); r += 8; }
          if (localOff === 0xffffffff && r + 8 <= lim) { localOff = u64(cd, r); r += 8; }
        }
        q += 4 + len;
      }
      p = extraEnd + commentLen;
      if (!name || name.charAt(name.length - 1) === '/') continue; // directory entry
      entries.push(zipEntry(file, { path: normPath(name), size: uncompSize, compSize: compSize, method: method, flags: flags, localOff: localOff }));
    }
    if (!entries.length) throw new Error('This zip archive is empty.');
    return { kind: 'zip', label: file.name || 'package.zip', entries: entries };
  };

  function zipEntry(file, e) {
    async function stream() {
      if (e.flags & 1) throw new Error('This zip is password protected. Extract it first, then choose the extracted folder.');
      const h = await view(file, e.localOff, e.localOff + 30);
      if (h.byteLength < 30 || h.getUint32(0, true) !== SIG_LOC) throw new Error('Damaged zip entry: ' + e.path);
      const start = e.localOff + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const blob = file.slice(start, start + e.compSize);
      if (e.method === 0) return blob.stream();
      if (e.method === 8) {
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('This browser cannot read zip files directly. Extract the zip and choose the extracted folder, or use a current version of Chrome, Edge or Firefox.');
        }
        return blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
      }
      throw new Error('This zip uses a compression type the browser cannot read (method ' + e.method + '). Extract it and choose the extracted folder instead.');
    }
    return {
      path: e.path,
      size: e.size,
      stream: stream,
      text: async function () { return new Response(await stream()).text(); },
      blob: async function () { return new Response(await stream()).blob(); }
    };
  }

  /* --------------------------------------------------------------- folder */
  function fileEntry(file, path) {
    return {
      path: normPath(path),
      size: file.size,
      stream: async function () { return file.stream(); },
      text: function () { return file.text(); },
      blob: async function () { return file; }
    };
  }

  /** From an <input type=file webkitdirectory> (or plain multiple) FileList. */
  SRC.fromFileList = function (files) {
    const entries = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      entries.push(fileEntry(f, f.webkitRelativePath || f.name));
    }
    if (!entries.length) throw new Error('That folder is empty.');
    const first = entries[0].path;
    return { kind: 'folder', label: first.indexOf('/') > 0 ? first.slice(0, first.indexOf('/')) : 'folder', entries: entries };
  };

  /* Lazy entry for drag-and-dropped folders: the File is only resolved when needed. */
  function lazyEntry(fsEntry, path) {
    let fp = null;
    function file() {
      if (!fp) fp = new Promise(function (res, rej) { fsEntry.file(res, rej); });
      return fp;
    }
    return {
      path: normPath(path),
      size: -1,
      resolveSize: async function () { const f = await file(); this.size = f.size; return f.size; },
      stream: async function () { return (await file()).stream(); },
      text: async function () { return (await file()).text(); },
      blob: async function () { return file(); }
    };
  }
  async function walk(fsEntry, prefix, out) {
    if (fsEntry.isFile) {
      out.push(lazyEntry(fsEntry, prefix + fsEntry.name));
    } else if (fsEntry.isDirectory) {
      const reader = fsEntry.createReader();
      for (;;) {
        const batch = await new Promise(function (res, rej) { reader.readEntries(res, rej); });
        if (!batch.length) break;
        for (let i = 0; i < batch.length; i++) await walk(batch[i], prefix + fsEntry.name + '/', out);
      }
    }
  }

  /**
   * Capture a drop synchronously (the DataTransfer is only valid during the event),
   * returning a function that resolves to a source.
   */
  SRC.captureDrop = function (dt) {
    const fsEntries = [];
    const files = [];
    if (dt.items && dt.items.length) {
      for (let i = 0; i < dt.items.length; i++) {
        const it = dt.items[i];
        if (it.kind !== 'file') continue;
        const en = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
        if (en) fsEntries.push(en);
        else { const f = it.getAsFile(); if (f) files.push(f); }
      }
    } else if (dt.files) {
      for (let i = 0; i < dt.files.length; i++) files.push(dt.files[i]);
    }
    return async function () {
      // a single zip file
      if (fsEntries.length === 1 && fsEntries[0].isFile) {
        const f = await new Promise(function (res, rej) { fsEntries[0].file(res, rej); });
        if (/\.zip$/i.test(f.name)) return SRC.fromZip(f);
        files.push(f);
      } else if (fsEntries.length) {
        const out = [];
        for (let i = 0; i < fsEntries.length; i++) await walk(fsEntries[i], '', out);
        if (out.length === 1 && /\.zip$/i.test(out[0].path)) return SRC.fromZip(await out[0].blob());
        if (!out.length) throw new Error('That folder is empty.');
        return { kind: 'folder', label: fsEntries[0].name || 'folder', entries: out };
      }
      if (files.length === 1 && /\.zip$/i.test(files[0].name)) return SRC.fromZip(files[0]);
      if (files.length) return SRC.fromFileList(files);
      throw new Error('Nothing readable was dropped. Drop your Discord package .zip, or the extracted folder.');
    };
  };

  /* -------------------------------------------------------------- virtual */
  SRC.fromVirtual = function (map, label) {
    const entries = [];
    map.forEach(function (str, path) {
      entries.push({
        path: normPath(path),
        size: str.length,
        stream: async function () { return new Blob([str]).stream(); },
        text: async function () { return str; },
        blob: async function () { return new Blob([str]); }
      });
    });
    return { kind: 'demo', label: label || 'demo data', entries: entries };
  };
})();
