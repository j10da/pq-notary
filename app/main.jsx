import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AsentumProvider, ConnectButton, useContract, useWallet } from '@asentum/connect';
import './design.js';

const CONTRACT = 'ase1t72kpa78tndg94dd7yl3wapyhhx6au4ejxxxs5';
const RPC = 'https://testnet.asentum.com';

// Fast confirmations: success as soon as the stamp transaction is included
// in a block, then locked in once that block is finalized.
// @asentum/connect returns the tx hash immediately; inclusion comes from
// /receipts/<hash> and finality from /v3/heads (finalized height).
async function waitFastConfirmation(txHash, hooks) {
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
            hooks.onIncluded(blockNumber);
          }
        }
      } else {
        const r = await fetch(RPC + '/v3/heads');
        if (r.ok) {
          const heads = await r.json();
          if (Number(heads.finalized) >= blockNumber) {
            return { blockNumber, final: true };
          }
        }
      }
    } catch (e) {
      if (e.message === 'transaction failed on-chain') throw e;
    }
    await new Promise((res) => setTimeout(res, 1000));
  }
  return { blockNumber, final: false };
}

function Bridge() {
  const notary = useContract(CONTRACT);
  const wallet = useWallet();

  useEffect(() => {
    window.__pqNotary = {
      connected: () => wallet.connected,
      address: () => wallet.ase1Address || wallet.address,
      openConnect: () => wallet.openConnect(),
      view: (method, args) => notary.view(method, args),
      stamp: async (hash, title, hooks) => {
        const txHash = await notary.call('stamp', [hash, title], '0');
        hooks.onSent(txHash);
        const conf = await waitFastConfirmation(txHash, hooks);
        return {
          txHash,
          address: wallet.ase1Address || wallet.address,
          blockNumber: conf.blockNumber,
          final: conf.final,
        };
      },
    };
  });

  return <ConnectButton text="Connect Wallet" bg="#067a5b" color="#ffffff" radius={12} />;
}

createRoot(document.getElementById('walletSlot')).render(
  <AsentumProvider rpc={RPC} dappName="PQ Notary" telegramBot="AsentumWalletBot">
    <Bridge />
  </AsentumProvider>
);
