// PQ Notary — post-quantum document timestamping for Asentum testnet.
// Proof a document existed, signed for the quantum era.
//
// Anyone stamps a document's SHA-256 hash on-chain; the document itself
// never leaves the stamper's device. Each stamp records the stamper
// (whose transaction carries a Dilithium3 / ML-DSA-65 signature), block
// height, and block timestamp. Anyone can look up every stamp for a hash;
// duplicate hashes are allowed and the earliest stamp is highlighted.
//
// Admin powers (disclosed): the deployer can pause NEW stamps only.
// Existing stamps cannot be altered or deleted. No upgrade path.
// A blockchain timestamp is evidence of existence, not a notarial act.

({
  init() {
    if (storage.get('admin') != null) throw new Error('already initialised');
    storage.set('admin', msg.sender);
    storage.set('paused', '0');
    storage.set('stampCount', '0');
    emit('Initialized', { admin: msg.sender });
  },

  setPaused(flag) {
    if (msg.sender !== storage.get('admin')) throw new Error('only admin');
    storage.set('paused', flag ? '1' : '0');
    emit('PauseChanged', { paused: flag ? '1' : '0' });
  },

  stamp(hash, title) {
    if (storage.get('paused') === '1') throw new Error('stamping paused');
    const h = String(hash || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('hash must be sha256 hex');
    const t = String(title || '').trim();
    if (t.length > 120) throw new Error('title too long');
    const id = Number(storage.get('stampCount') || '0') + 1;
    const record = {
      hash: h,
      stamper: msg.sender,
      title: t,
      height: String(chain.blockHeight),
      timestamp: String(chain.blockTimestamp),
    };
    storage.set('stamp:' + id, JSON.stringify(record));
    storage.set('stampCount', String(id));
    const key = 'stampsByHash:' + h;
    const ids = JSON.parse(storage.get(key) || '[]');
    ids.push(id);
    storage.set(key, JSON.stringify(ids));
    emit('Stamped', { id: String(id), hash: h, stamper: msg.sender });
    return String(id);
  },

  getStamp(id) {
    const raw = storage.get('stamp:' + id);
    if (!raw) throw new Error('stamp not found');
    return raw;
  },

  getStamps(hash) {
    const h = String(hash || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('hash must be sha256 hex');
    const ids = JSON.parse(storage.get('stampsByHash:' + h) || '[]');
    const out = ids.map((id) => {
      const r = JSON.parse(storage.get('stamp:' + id));
      r.id = String(id);
      return r;
    });
    return JSON.stringify(out);
  },

  stampCount() {
    return storage.get('stampCount') || '0';
  },

  firstStampAt(hash) {
    const all = JSON.parse(this.getStamps(hash));
    if (!all.length) return '';
    return all[0].timestamp;
  },
})
