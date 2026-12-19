import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AsentumProvider, ConnectButton, useContract, useWallet } from '@asentum/connect';

const CONTRACT = 'ase1t72kpa78tndg94dd7yl3wapyhhx6au4ejxxxs5';
const RPC = 'https://testnet.asentum.com';

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function App() {
  const notary = useContract(CONTRACT);
  const { connected, openConnect } = useWallet();
  const [hash, setHash] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [count, setCount] = useState('…');
  const [status, setStatus] = useState('');
  const [stamps, setStamps] = useState(null);

  useEffect(() => {
    notary.view('stampCount', []).then(setCount).catch(() => setCount('?'));
  }, []);

  async function verify() {
    if (!hash) { setStatus('Hash a file or text first.'); return; }
    setStatus('Reading chain…');
    try {
      const out = JSON.parse(await notary.view('getStamps', [hash]));
      setStamps(out);
      setStatus(out.length ? '' : 'No stamps found for this hash yet.');
    } catch (e) { setStatus('Lookup failed: ' + (e.message || e)); }
  }

  // Fast confirmations: show success as soon as the stamp transaction is
  // included in a block, then lock it in once that block is finalized.
  // @asentum/connect returns the tx hash immediately; inclusion comes from
  // /receipts/<hash> and finality from /v3/heads (finalized height).
  async function waitFastConfirmation(txHash) {
    const deadline = Date.now() + 180000;
    let blockNumber = null;
    while (Date.now() < deadline) {
      try {
        if (blockNumber === null) {
          const r = await fetch(RPC + '/receipts/' + txHash);
          if (r.ok) {
            const j = await r.json();
            if (j && j.blockNumber) {
              blockNumber = Number(j.blockNumber);
              if (j.success === false) throw new Error('transaction failed on-chain');
              setStatus('✓ Stamped — included in block ' + blockNumber + '. Waiting for finality… Transaction: ' + txHash);
              notary.view('stampCount', []).then(setCount).catch(() => {});
            }
          }
        } else {
          const r = await fetch(RPC + '/v3/heads');
          if (r.ok) {
            const heads = await r.json();
            if (Number(heads.finalized) >= blockNumber) {
              setStatus('✓✓ Stamped and final — block ' + blockNumber + ' is finalized. Transaction: ' + txHash);
              return;
            }
          }
        }
      } catch (e) {
        if (e.message === 'transaction failed on-chain') throw e;
      }
      await new Promise((res) => setTimeout(res, 1000));
    }
    setStatus(blockNumber === null
      ? 'Transaction sent, still waiting for inclusion. Transaction: ' + txHash
      : '✓ Stamped — included in block ' + blockNumber + ' (finality check timed out). Transaction: ' + txHash);
  }

  async function stamp() {
    if (!hash) { setStatus('Hash a file or text first.'); return; }
    if (!connected) { openConnect(); return; }
    try {
      setStatus('Waiting for wallet approval…');
      const txHash = await notary.call('stamp', [hash, title.trim()], '0');
      setStatus('Transaction sent — waiting for inclusion in a block… Transaction: ' + txHash);
      await waitFastConfirmation(txHash);
    } catch (e) { setStatus('Stamping failed: ' + (e.message || e)); }
  }

  return (
    <div className="wrap">
      <h1>PQ Notary</h1>
      <p className="sub">Proof a document existed, signed for the quantum era. Your file never leaves this device — only its SHA-256 hash is stamped on Asentum testnet, in a transaction signed with Dilithium3 (ML-DSA-65).</p>
      <p className="note">Contract: <code>{CONTRACT}</code> · Total stamps: <b>{count}</b></p>
      <div style={{display:'flex',justifyContent:'flex-end',margin:'10px 0'}}><ConnectButton text="Connect Wallet" /></div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>1. Hash your document</h2>
        <input type="file" onChange={async (e) => { const f = e.target.files[0]; if (f) setHash(await sha256Hex(await f.arrayBuffer())); }} />
        <p className="note">…or paste text:</p>
        <textarea rows="3" value={text} onChange={(e) => setText(e.target.value)} placeholder="Text to hash" />
        <button className="secondary" onClick={async () => setHash(await sha256Hex(new TextEncoder().encode(text)))}>Hash text</button>
        <p>Hash: <code>{hash || '—'}</code></p>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>2. Stamp it on-chain</h2>
        <input type="text" maxLength="120" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional title (max 120 characters)" />
        <button onClick={stamp}>Stamp with my wallet</button>
        <p className="note">{status || 'Connect with the Telegram wallet (six-digit code to the bot) or the Asentum Wallet extension. Your wallet asks you to approve the stamp transaction.'}</p>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>3. Verify</h2>
        <button className="secondary" onClick={verify}>Look up stamps for this hash</button>
        {stamps && stamps.map((s, i) => (
          <div className="stamp" key={s.id}>
            <b>Stamp #{s.id}</b>{i === 0 ? ' · earliest' : ''}<br />
            Stamper: <code>{s.stamper}</code><br />
            Title: {s.title || '—'}<br />
            {s.height && s.height !== 'undefined' ? 'Block ' + s.height + ' · ' : ''}{new Date(Number(s.timestamp)).toLocaleString()}
          </div>
        ))}
      </div>
      <p className="note">A blockchain timestamp is evidence of existence, not a notarial act. Testnet stamps are free and carry no monetary value. Admin powers: the deployer can pause new stamps only; existing stamps cannot be altered or deleted. Built by an Asentum validator operator — <a href="https://asentum.nexus-command.app/">operator tools</a> · <a href="https://airdrop.asentum.com/?r=VG30SZRO">my invite link</a>.</p>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <AsentumProvider rpc={RPC} dappName="PQ Notary" telegramBot="AsentumWalletBot">
    <App />
  </AsentumProvider>
);
