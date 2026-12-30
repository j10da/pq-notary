// PQ Notary page behaviour: local SHA-256 hashing, bilingual UI,
// certificate rendering, and real contract reads/writes through the
// @asentum/connect bridge exposed by main.jsx (window.__pqNotary).

(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var state = {
    mode: "file",          // file | text
    hash: null,
    name: null,
    size: null,
    wallet: null,
    stamps: {},            // hash -> {nameEn, nameId, timeDate, wallet, tx}
    lastRec: null,
    lastVerify: null
  };

  /* ---------- i18n (default English, Indonesian optional) ---------- */
  var LANG = "en";
  var DYN = {
    en: {
      copyFail: "Could not copy — please copy it manually",
      hashCopied: "Hash copied",
      walletConnected: "Wallet connected — ready to stamp",
      connectFirst: "Connect your wallet first to sign the stamp",
      verifyLinkCopied: "Verification link copied",
      certDownloaded: "Certificate downloaded",
      fileReadFail: "Could not read that file — try another one",
      hashing: function(n){ return "Hashing " + n + "…"; },
      tapChange: "tap to change file",
      dropTitle: "Drag a file here, or tap to choose",
      dropSub: "PDF, photo, archive — anything. The file stays on your device.",
      directText: function(n){ return "Direct text (" + n + " characters)"; },
      recordedSub: function(time, tx){ return "Recorded " + time + " · transaction " + tx; },
      resultSubDefault: "Your certificate is ready to share — anyone can verify it.",
      certKicker: "S T A M P   C E R T I F I C A T E   ·   P Q   N O T A R Y",
      certTitle: "This document is recorded on Asentum",
      doc: "Document", recorded: "Recorded", signer: "Signer", tx: "Transaction", status: "Status",
      certFile: "pq-notary-certificate-",
      justStamped: "Just stamped", final: "Final", included: "Included", stampFailed: "Stamping failed: ", verifyFailed: "Lookup failed: ", feedEmpty: "No stamps on-chain yet.", feedError: "Could not read the contract right now.", feedLoading: "Reading the contract…", noTitle: "Untitled stamp", earliest: "earliest"
    },
    id: {
      copyFail: "Gagal menyalin — salin manual ya",
      hashCopied: "Hash tersalin",
      walletConnected: "Wallet terhubung — siap mencap",
      connectFirst: "Hubungkan wallet dulu untuk menandatangani cap",
      verifyLinkCopied: "Tautan verifikasi tersalin",
      certDownloaded: "Sertifikat diunduh",
      fileReadFail: "Gagal membaca file itu — coba file lain",
      hashing: function(n){ return "Menghitung hash " + n + "…"; },
      tapChange: "ketuk untuk mengganti file",
      dropTitle: "Tarik file ke sini, atau ketuk untuk memilih",
      dropSub: "PDF, foto, arsip — apa pun. File tetap di perangkatmu.",
      directText: function(n){ return "Teks langsung (" + n + " karakter)"; },
      recordedSub: function(time, tx){ return "Tercatat " + time + " · transaksi " + tx; },
      resultSubDefault: "Sertifikatmu siap dibagikan — siapa pun bisa memverifikasinya.",
      certKicker: "S E R T I F I K A T   C A P   ·   P Q   N O T A R Y",
      certTitle: "Dokumen ini tercatat di Asentum",
      doc: "Dokumen", recorded: "Dicatat", signer: "Penanda tangan", tx: "Transaksi", status: "Status",
      certFile: "sertifikat-pq-notary-",
      justStamped: "Baru dicap", final: "Final", included: "Masuk blok", stampFailed: "Pencapan gagal: ", verifyFailed: "Pencarian gagal: ", feedEmpty: "Belum ada cap on-chain.", feedError: "Kontrak belum bisa dibaca saat ini.", feedLoading: "Membaca kontrak…", noTitle: "Cap tanpa judul", earliest: "paling awal"
    }
  };
  function t(key){ return DYN[LANG][key]; }
  function localName(rec){ return LANG === "en" ? (rec.nameEn || rec.name) : (rec.nameId || rec.name); }
  function fmtTime(d){
    try {
      return new Intl.DateTimeFormat(LANG === "en" ? "en-US" : "id-ID", {
        day: "numeric", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta"
      }).format(d).replace(/\./g, ":") + " WIB";
    } catch(e){
      return d.toLocaleString(LANG === "en" ? "en-US" : "id-ID");
    }
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg){
    var t = $("toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ t.classList.remove("on"); }, 2600);
  }
  function copyText(text, okMsg){
    function done(){ toast(okMsg); }
    if (navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(done, function(){ fallback(); });
    } else fallback();
    function fallback(){
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch(e){ toast(t("copyFail")); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- hashing (real SHA-256, local) ---------- */
  function sha256Hex(buffer){
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (window.crypto && crypto.subtle && crypto.subtle.digest){
      return crypto.subtle.digest("SHA-256", bytes).then(function(digest){
        return Array.prototype.map.call(new Uint8Array(digest), function(b){
          return b.toString(16).padStart(2, "0");
        }).join("");
      }).catch(function(){ return sha256Fallback(bytes); });
    }
    return Promise.resolve(sha256Fallback(bytes));
  }
  /* Pure-JS SHA-256 for contexts without crypto.subtle (non-secure origins). */
  function sha256Fallback(bytes){
    var K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var len=bytes.length, bitLenHi=Math.floor(len/0x20000000), bitLenLo=(len<<3)>>>0;
    var total=((len+9+63)>>6)<<6, msg=new Uint8Array(total);
    msg.set(bytes); msg[len]=0x80;
    var dv=new DataView(msg.buffer);
    dv.setUint32(total-4,bitLenLo); dv.setUint32(total-8,bitLenHi);
    var w=new Uint32Array(64);
    function rotr(x,n){return (x>>>n)|(x<<(32-n));}
    for(var off=0;off<total;off+=64){
      for(var t=0;t<16;t++) w[t]=dv.getUint32(off+t*4);
      for(t=16;t<64;t++){
        var s0=rotr(w[t-15],7)^rotr(w[t-15],18)^(w[t-15]>>>3);
        var s1=rotr(w[t-2],17)^rotr(w[t-2],19)^(w[t-2]>>>10);
        w[t]=(w[t-16]+s0+w[t-7]+s1)>>>0;
      }
      var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
      for(t=0;t<64;t++){
        var S1=rotr(e,6)^rotr(e,11)^rotr(e,25);
        var ch=(e&f)^(~e&g);
        var t1=(h+S1+ch+K[t]+w[t])>>>0;
        var S0=rotr(a,2)^rotr(a,13)^rotr(a,22);
        var maj=(a&b)^(a&c)^(b&c);
        var t2=(S0+maj)>>>0;
        h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
      }
      H[0]=(H[0]+a)>>>0;H[1]=(H[1]+b)>>>0;H[2]=(H[2]+c)>>>0;H[3]=(H[3]+d)>>>0;
      H[4]=(H[4]+e)>>>0;H[5]=(H[5]+f)>>>0;H[6]=(H[6]+g)>>>0;H[7]=(H[7]+h)>>>0;
    }
    return H.map(function(x){return x.toString(16).padStart(8,"0");}).join("");
  }
  function fmtSize(n){
    if (n == null) return "";
    if (n < 1024) return n + " B";
    var sep = LANG === "id" ? "," : ".";
    if (n < 1024*1024) return (n/1024).toFixed(1).replace(".", sep) + " KB";
    return (n/(1024*1024)).toFixed(2).replace(".", sep) + " MB";
  }
  function setHash(hash, name, size, nameEn, nameId){
    state.hash = hash; state.name = name; state.size = size;
    state.nameEn = nameEn || name; state.nameId = nameId || name;
    $("hashVal").textContent = hash;
    $("fileMeta").textContent = localName(state) + (size != null ? " · " + fmtSize(size) : "");
    $("hashBox").classList.add("on");
    $("stampBtn").disabled = false;
    $("copyHashBtn").disabled = false;
    $("result").classList.remove("on");
    $("progress").classList.remove("on");
  }
  function clearHash(){
    state.hash = null; state.name = null; state.size = null; state.nameEn = null; state.nameId = null;
    $("hashBox").classList.remove("on");
    $("stampBtn").disabled = true;
    $("copyHashBtn").disabled = true;
  }

  /* ---------- tabs ---------- */
  function showPanel(which){
    var stamp = which === "stamp";
    $("tabStamp").setAttribute("aria-selected", stamp ? "true" : "false");
    $("tabVerify").setAttribute("aria-selected", stamp ? "false" : "true");
    $("panelStamp").classList.toggle("hidden", !stamp);
    $("panelVerify").classList.toggle("hidden", stamp);
  }
  $("tabStamp").addEventListener("click", function(){ showPanel("stamp"); });
  $("tabVerify").addEventListener("click", function(){ showPanel("verify"); });
  document.querySelectorAll("[data-goto-verify]").forEach(function(a){
    a.addEventListener("click", function(){ showPanel("verify"); });
  });

  /* ---------- mode file / text ---------- */
  function setMode(mode){
    state.mode = mode;
    $("modeFile").setAttribute("aria-pressed", mode === "file" ? "true" : "false");
    $("modeText").setAttribute("aria-pressed", mode === "text" ? "true" : "false");
    $("fileInputWrap").classList.toggle("hidden", mode !== "file");
    $("textInputWrap").classList.toggle("hidden", mode !== "text");
    clearHash();
    $("result").classList.remove("on");
    if (mode === "text") hashText();
  }
  $("modeFile").addEventListener("click", function(){ setMode("file"); });
  $("modeText").addEventListener("click", function(){ setMode("text"); });

  var textTimer = null;
  function hashText(){
    var v = $("textInput").value;
    if (!v.trim()){ clearHash(); return; }
    var bytes = new TextEncoder().encode(v);
    sha256Hex(bytes).then(function(h){
      if (state.mode === "text") setHash(h, DYN[LANG].directText(v.length), bytes.length,
        DYN.en.directText(v.length), DYN.id.directText(v.length));
    });
  }
  $("textInput").addEventListener("input", function(){
    clearTimeout(textTimer); textTimer = setTimeout(hashText, 220);
  });

  /* ---------- file drop ---------- */
  var drop = $("drop"), picker = $("filePicker");
  function handleFile(file){
    if (!file) return;
    drop.querySelector("b").textContent = t("hashing")(file.name);
    file.arrayBuffer().then(function(buf){
      return sha256Hex(buf);
    }).then(function(h){
      drop.querySelector("b").textContent = file.name;
      drop.querySelector("span").textContent = fmtSize(file.size) + " · " + t("tapChange");
      setHash(h, file.name, file.size);
    }).catch(function(){
      toast(t("fileReadFail"));
    });
  }
  drop.addEventListener("click", function(){ picker.click(); });
  drop.addEventListener("keydown", function(e){
    if (e.key === "Enter" || e.key === " "){ e.preventDefault(); picker.click(); }
  });
  picker.addEventListener("change", function(){ handleFile(picker.files[0]); });
  ["dragenter","dragover"].forEach(function(ev){
    drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.add("over"); });
  });
  ["dragleave","drop"].forEach(function(ev){
    drop.addEventListener(ev, function(e){ e.preventDefault(); drop.classList.remove("over"); });
  });
  drop.addEventListener("drop", function(e){
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    handleFile(f);
  });

  $("copyHashBtn").addEventListener("click", function(){
    if (state.hash) copyText(state.hash, t("hashCopied"));
  });

  /* ---------- real wallet + contract (via @asentum/connect bridge) ---------- */
  function bridge(){
    return new Promise(function(resolve, reject){
      var tries = 0;
      (function poll(){
        if (window.__pqNotary) return resolve(window.__pqNotary);
        if (++tries > 100) return reject(new Error("wallet kit not ready"));
        setTimeout(poll, 100);
      })();
    });
  }
  function shortAddr(a){
    if (!a) return "—";
    return a.length > 18 ? a.slice(0, 10) + "…" + a.slice(-6) : a;
  }
  var stamping = false;
  $("stampBtn").addEventListener("click", function(){
    if (!state.hash || stamping) return;
    stamping = true;
    $("stampBtn").disabled = true;
    $("result").classList.remove("on");
    var prog = $("progress");
    prog.classList.add("on");
    var steps = prog.querySelectorAll(".step");
    steps.forEach(function(st){ st.className = "step"; st.querySelector(".ic").textContent = String(+st.dataset.step + 1); });
    function mark(i, cls){
      steps[i].className = "step " + cls;
      if (cls === "done") steps[i].querySelector(".ic").textContent = "✓";
    }
    mark(0, "done"); mark(1, "doing");
    var title = String(localName(state) || "").slice(0, 120);
    bridge().then(function(api){
      if (!api.connected()){ api.openConnect(); throw new Error(t("connectFirst")); }
      return api.stamp(state.hash, title, {
        onSent: function(){ mark(1, "done"); mark(2, "doing"); },
        onIncluded: function(){ mark(2, "done"); mark(3, "doing"); }
      }).then(function(res){
        mark(2, "done"); mark(3, res.final ? "done" : "doing");
        var rec = {
          name: localName(state), nameEn: state.nameEn, nameId: state.nameId,
          timeDate: new Date(), wallet: res.address, tx: res.txHash, final: res.final
        };
        state.lastRec = rec;
        $("certName").textContent = localName(rec);
        $("certTime").textContent = fmtTime(rec.timeDate);
        $("certWallet").textContent = shortAddr(rec.wallet);
        $("certTx").textContent = shortAddr(rec.tx);
        $("certStatus").textContent = (res.final ? t("final") : t("included")) + " ✓";
        $("certHash").textContent = "SHA-256  " + state.hash;
        $("resultSub").textContent = t("recordedSub")(fmtTime(rec.timeDate), shortAddr(rec.tx));
        $("result").classList.add("on");
        loadFeed();
        $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }).catch(function(e){
      toast(t("stampFailed") + (e && e.message ? e.message : e));
    }).then(function(){
      stamping = false;
      $("stampBtn").disabled = false;
    });
  });

  $("againBtn").addEventListener("click", function(){
    $("result").classList.remove("on");
    $("progress").classList.remove("on");
    clearHash();
    if (state.mode === "text"){ $("textInput").value = ""; $("textInput").focus(); }
    else {
      drop.querySelector("b").textContent = t("dropTitle");
      drop.querySelector("span").textContent = t("dropSub");
      picker.value = "";
    }
    $("toolCard").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("copyVerifyBtn").addEventListener("click", function(){
    if (!state.hash) return;
    copyText(location.origin + location.pathname + "#verify=" + state.hash, t("verifyLinkCopied"));
  });

  /* certificate download as PNG drawn on canvas */
  $("downloadCertBtn").addEventListener("click", function(){
    if (!state.hash) return;
    var rec = state.lastRec || {};
    var c = document.createElement("canvas");
    c.width = 1200; c.height = 760;
    var x = c.getContext("2d");
    x.fillStyle = "#fdfbf5"; x.fillRect(0, 0, 1200, 760);
    x.strokeStyle = "#d9cfae"; x.lineWidth = 2; x.strokeRect(28, 28, 1144, 704);
    x.fillStyle = "#8a6d1f"; x.font = "700 26px Manrope, sans-serif";
    x.fillText(t("certKicker"), 70, 105);
    x.fillStyle = "#1c2a25"; x.font = "italic 500 52px Newsreader, Georgia, serif";
    x.fillText(t("certTitle"), 70, 175);
    x.font = "400 28px Manrope, sans-serif";
    var rows = [
      [t("doc"), localName(rec) || state.name || "-"],
      [t("recorded"), rec.timeDate ? fmtTime(rec.timeDate) : "-"],
      [t("signer"), shortAddr(rec.wallet)],
      [t("tx"), shortAddr(rec.tx)],
      [t("status"), rec.final === false ? t("included") : t("final")]
    ];
    var y = 245;
    rows.forEach(function(r){
      x.strokeStyle = "#ddd3b4"; x.setLineDash([6, 6]);
      x.beginPath(); x.moveTo(70, y - 38); x.lineTo(1130, y - 38); x.stroke();
      x.setLineDash([]);
      x.fillStyle = "#6d7a72"; x.fillText(r[0], 70, y);
      x.fillStyle = "#1c2a25"; x.font = "700 28px Manrope, sans-serif";
      var val = String(r[1]); if (val.length > 42) val = val.slice(0, 41) + "…";
      x.fillText(val, 430, y);
      x.font = "400 28px Manrope, sans-serif";
      y += 62;
    });
    x.fillStyle = "#f4efdd"; x.fillRect(70, y - 20, 1060, 96);
    x.fillStyle = "#1c2a25"; x.font = "400 24px 'JetBrains Mono', monospace";
    x.fillText("SHA-256  " + state.hash.slice(0, 32), 92, y + 24);
    x.font = "400 23px 'JetBrains Mono', monospace";
    x.fillText(state.hash.slice(32), 92, y + 62);
    /* seal */
    x.save();
    x.translate(1010, 560); x.rotate(-0.21);
    x.strokeStyle = "rgba(10,138,104,.8)"; x.lineWidth = 5;
    x.beginPath(); x.arc(0, 0, 105, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 88, 0, Math.PI * 2); x.stroke();
    x.fillStyle = "rgba(8,110,82,.95)"; x.textAlign = "center";
    x.font = "800 30px Manrope, sans-serif"; x.fillText("PQ NOTARY", 0, -12);
    x.font = "700 24px Manrope, sans-serif";
    x.fillText("DILITHIUM3", 0, 24); x.fillText("ASENTUM", 0, 58);
    x.restore();
    var a = document.createElement("a");
    a.download = t("certFile") + state.hash.slice(0, 8) + ".png";
    a.href = c.toDataURL("image/png");
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast(t("certDownloaded"));
  });

  /* ---------- verify (reads the real contract) ---------- */
  var latestHash = null;
  function doVerify(){
    var raw = $("verifyInput").value.trim().toLowerCase().replace(/^0x/, "");
    if (!/^[0-9a-f]{64}$/.test(raw)){
      state.lastVerify = { kind: "invalid", raw: raw };
      renderVerify();
      return;
    }
    state.lastVerify = { kind: "loading", raw: raw };
    renderVerify();
    bridge().then(function(api){ return api.view("getStamps", [raw]); })
      .then(function(out){
        var list = typeof out === "string" ? JSON.parse(out) : out;
        state.lastVerify = list && list.length
          ? { kind: "found", raw: raw, list: list }
          : { kind: "miss", raw: raw };
        renderVerify();
      })
      .catch(function(e){
        state.lastVerify = { kind: "error", raw: raw, msg: String(e && e.message ? e.message : e) };
        renderVerify();
      });
  }
  function renderVerify(){
    var v = state.lastVerify;
    if (!v) return;
    var out = $("verifyOut");
    out.classList.add("on");
    var en = LANG === "en";
    if (v.kind === "invalid"){
      out.innerHTML = en
        ? '<div class="verify-card miss"><h3>Hash not valid</h3><p>A SHA-256 hash is 64 hexadecimal characters (0–9, a–f). Check your copy again — make sure no spaces or characters are missing.</p></div>'
        : '<div class="verify-card miss"><h3>Hash tidak valid</h3><p>Hash SHA-256 itu 64 karakter heksadesimal (0–9, a–f). Periksa lagi salinannya — jangan sampai ada spasi atau karakter yang tertinggal.</p></div>';
    } else if (v.kind === "loading"){
      out.innerHTML = '<div class="verify-card"><p>' + escapeHtml(t("feedLoading")) + '</p></div>';
    } else if (v.kind === "error"){
      out.innerHTML = '<div class="verify-card miss"><h3>' + escapeHtml(t("verifyFailed")) + escapeHtml(v.msg) + '</h3></div>';
    } else if (v.kind === "found"){
      var rows = v.list.map(function(r, i){
        var when = fmtTime(new Date(Number(r.timestamp)));
        return '<p><b>#' + escapeHtml(r.id) + (i === 0 ? ' · ' + escapeHtml(t("earliest")) : '') + '</b> ' +
          escapeHtml(r.title || t("noTitle")) + ' · ' + escapeHtml(when) +
          ' · <span class="mono">' + escapeHtml(shortAddr(r.stamper)) + '</span></p>';
      }).join("");
      out.innerHTML = '<div class="verify-card ok"><h3>✓ ' +
        (en ? "Stamp found — this document is recorded" : "Cap ditemukan — dokumen ini tercatat") +
        '</h3>' + rows + '<p class="mono" style="margin-top:8px">' + v.raw + '</p></div>';
    } else {
      out.innerHTML = en
        ? '<div class="verify-card miss"><h3>Not stamped yet</h3><p>No stamp for this hash exists in the PQ Notary contract on Asentum testnet. Stamp the document in the next tab to record it.</p><p class="mono" style="margin-top:8px">' + v.raw + '</p></div>'
        : '<div class="verify-card miss"><h3>Belum dicap</h3><p>Belum ada cap untuk hash ini di kontrak PQ Notary di testnet Asentum. Cap dokumennya di tab sebelah untuk mencatatnya.</p><p class="mono" style="margin-top:8px">' + v.raw + '</p></div>';
    }
  }
  function escapeHtml(s){
    return String(s).replace(/[&<>\"']/g, function(ch){
      return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch];
    });
  }
  $("verifyBtn").addEventListener("click", doVerify);
  $("verifyInput").addEventListener("keydown", function(e){ if (e.key === "Enter") doVerify(); });
  $("verifySampleBtn").addEventListener("click", function(){
    if (latestHash){ $("verifyInput").value = latestHash; doVerify(); }
  });

  /* ---------- feed (real on-chain stamps) ---------- */
  var feedItems = [];
  var feedState = "loading";
  function feedRow(item){
    var div = document.createElement("div");
    div.className = "feed-row";
    div.innerHTML =
      '<span class="feed-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21h14"/><path d="M6 21v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"/><path d="M12 3a3 3 0 0 1 3 3c0 2-1 3-1 5h-4c0-2-1-3-1-5a3 3 0 0 1 3-3z"/></svg></span>' +
      '<span class="feed-main"><b></b><span></span></span>' +
      '<span class="feed-when"></span>';
    div.querySelector("b").textContent = item.title || t("noTitle");
    div.querySelector(".feed-main span").textContent = item.hash.slice(0, 18) + "…" + item.hash.slice(-8);
    div.querySelector(".feed-when").innerHTML = escapeHtml(fmtTime(item.timeDate)) +
      '<br><span class="pill gold">' + escapeHtml(t("final")) + "</span>";
    return div;
  }
  function renderFeed(){
    var list = $("feedList");
    list.innerHTML = "";
    if (feedState !== "ok" || !feedItems.length){
      var div = document.createElement("div");
      div.className = "feed-row";
      div.innerHTML = '<span class="feed-main"><span></span></span>';
      div.querySelector("span span").textContent =
        feedState === "loading" ? t("feedLoading") : feedState === "error" ? t("feedError") : t("feedEmpty");
      list.appendChild(div);
      return;
    }
    feedItems.forEach(function(item){ list.appendChild(feedRow(item)); });
  }
  function loadFeed(){
    feedState = "loading"; renderFeed();
    bridge().then(function(api){
      return api.view("stampCount", []).then(function(count){
        var n = Number(count) || 0;
        var ids = [];
        for (var id = n; id >= Math.max(1, n - 4); id--) ids.push(id);
        return Promise.all(ids.map(function(id){
          return api.view("getStamp", [String(id)]).then(function(raw){
            var r = typeof raw === "string" ? JSON.parse(raw) : raw;
            r.id = String(id);
            r.timeDate = new Date(Number(r.timestamp));
            return r;
          });
        }));
      });
    }).then(function(items){
      feedItems = items;
      feedState = "ok";
      if (items.length){
        latestHash = items[0].hash;
        $("heroCertName").textContent = items[0].title || t("noTitle");
        $("heroCertTime").textContent = fmtTime(items[0].timeDate);
        $("heroCertWallet").textContent = shortAddr(items[0].stamper);
        $("heroCertHash").textContent = "SHA-256  " + items[0].hash;
      }
      renderFeed();
    }).catch(function(){
      feedState = "error";
      renderFeed();
    });
  }
  loadFeed();

  /* ---------- apply language to the whole page ---------- */
  function pick(en, id){ return LANG === "en" ? en : id; }
  function setText(sel, en, id){
    var el = document.querySelector(sel);
    if (el) el.textContent = pick(en, id);
  }
  function setHTML(sel, en, id){
    var el = document.querySelector(sel);
    if (el) el.innerHTML = pick(en, id);
  }
  function setAllText(sel, pairs){
    document.querySelectorAll(sel).forEach(function(el, i){
      if (pairs[i]) el.textContent = pick(pairs[i][0], pairs[i][1]);
    });
  }
  function setAllHTML(sel, pairs){
    document.querySelectorAll(sel).forEach(function(el, i){
      if (pairs[i]) el.innerHTML = pick(pairs[i][0], pairs[i][1]);
    });
  }
  function setNodeText(el, en, id){
    if (!el) return;
    for (var i = 0; i < el.childNodes.length; i++){
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.textContent.trim()){
        n.textContent = " " + pick(en, id) + " ";
        return;
      }
    }
  }

  function applyLang(lang){
    LANG = lang;
    document.documentElement.lang = lang;
    $("langEn").setAttribute("aria-pressed", lang === "en" ? "true" : "false");
    $("langId").setAttribute("aria-pressed", lang === "id" ? "true" : "false");
    document.title = pick(
      "PQ Notary — Post-Quantum Document Stamping on Asentum",
      "PQ Notary — Cap Dokumen Post-Quantum di Asentum");
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", pick(
      "Prove your document existed today. A SHA-256 hash is created in your browser, stamped with a Dilithium3 signature on Asentum, and verifiable by anyone.",
      "Buktikan dokumenmu sudah ada hari ini. Hash SHA-256 dibuat di browser, dicap dengan tanda tangan Dilithium3 di Asentum, bisa diverifikasi siapa pun."));

    /* nav */
    document.querySelector(".nav-links").setAttribute("aria-label", pick("Navigation", "Navigasi"));
    setAllText(".nav-links a", [
      ["Stamp a Document", "Cap Dokumen"],
      ["How It Works", "Cara Kerja"],
      ["Why PQ", "Kenapa PQ"],
      ["Latest Stamps", "Cap Terbaru"],
      ["FAQ", "FAQ"]
    ]);

    /* hero */
    setNodeText(document.querySelector(".eyebrow"), "Live on the Asentum testnet", "Live di testnet Asentum");
    setHTML("h1",
      "Proof your document existed — <em>before</em> anyone can deny it.",
      "Bukti dokumenmu sudah ada — <em>sebelum</em> siapa pun bisa menyangkalnya.");
    setHTML(".hero p.lead",
      "Stamp your document’s fingerprint onto the Asentum blockchain with a quantum-resistant <strong>Dilithium3</strong> signature. The file <strong>never leaves your device</strong> — only its hash goes on-chain.",
      "Cap sidik jari dokumenmu ke blockchain Asentum dengan tanda tangan <strong>Dilithium3</strong> yang tahan komputer kuantum. File-nya <strong>tidak pernah meninggalkan perangkatmu</strong> — yang naik ke chain hanya hash-nya.");
    setAllText(".hero-cta a", [
      ["Stamp a document now", "Cap dokumen sekarang"],
      ["Verify a stamp", "Verifikasi sebuah cap"]
    ]);
    setAllHTML(".hero-facts div", [
      ["<b>0 files uploaded</b>hash created locally in your browser", "<b>0 file diunggah</b>hash dibuat lokal di browser"],
      ["<b>Dilithium3</b>post-quantum signature", "<b>Dilithium3</b>tanda tangan post-quantum"],
      ["<b>Public verification</b>anyone, no account needed", "<b>Verifikasi publik</b>siapa pun, tanpa akun"]
    ]);

    /* certificates (hero + result) */
    document.querySelector(".cert-mini").setAttribute("aria-label", pick("Example stamp certificate", "Contoh sertifikat cap"));
    var certLabels = [
      ["Document", "Dokumen"],
      ["Recorded", "Dicatat"],
      ["Signer", "Penanda tangan"],
      ["Transaction", "Transaksi"],
      ["Status", "Status"]
    ];
    document.querySelectorAll(".cert-mini").forEach(function(cert){
      setTextIn(cert, "h3", "Stamp Certificate · PQ Notary", "Sertifikat Cap · PQ Notary");
      setTextIn(cert, ".cert-title", "This document is recorded on Asentum", "Dokumen ini tercatat di Asentum");
      cert.querySelectorAll(".cert-row").forEach(function(row, i){
        var label = row.querySelector("span");
        /* hero cert has no Transaction row: its 4th row is Status */
        var pair = cert.classList.contains("cert-full") ? certLabels[i] : certLabels[i === 3 ? 4 : i];
        if (label && pair) label.textContent = pick(pair[0], pair[1]);
      });
    });

    /* tool */
    document.querySelector(".tabs").setAttribute("aria-label", pick("Mode", "Mode"));
    setNodeText($("tabStamp"), "Stamp Document", "Cap Dokumen");
    setNodeText($("tabVerify"), "Verify", "Verifikasi");
    document.querySelector(".mode-row").setAttribute("aria-label", pick("Input type", "Jenis masukan"));
    setText("#modeFile", "Document file", "File dokumen");
    setText("#modeText", "Direct text", "Teks langsung");
    $("drop").setAttribute("aria-label", pick("Choose a file to stamp", "Pilih file untuk dicap"));
    if (state.mode === "file" && state.hash && state.name){
      drop.querySelector("span").textContent = fmtSize(state.size) + " · " + t("tapChange");
    } else {
      drop.querySelector("b").textContent = t("dropTitle");
      drop.querySelector("span").textContent = t("dropSub");
    }
    setText('label[for="textInput"]', "Write the text you want to stamp", "Tulis teks yang mau dicap");
    $("textInput").placeholder = pick(
      "Example: I declare this work was completed today, December 31, 2026…",
      "Contoh: Saya menyatakan karya ini selesai pada hari ini, 31 Desember 2026…");
    setText(".hash-box .hb-head b", "Document fingerprint (SHA-256)", "Sidik jari dokumen (SHA-256)");
    setText(".hash-box .pill", "Created locally", "Dibuat lokal");
    if (state.hash){
      $("fileMeta").textContent = localName(state) + (state.size != null ? " · " + fmtSize(state.size) : "");
    }
    setText("#stampBtn", "Stamp on Asentum", "Cap di Asentum");
    setText("#copyHashBtn", "Copy hash", "Salin hash");
    setHTML("#panelStamp .note span",
      "The hash is computed in this browser and never uploaded. Stamping records only the hash in the PQ Notary contract on Asentum testnet — free, and signed by your own wallet.",
      "Hash dihitung di browser ini dan tidak pernah diunggah. Pencapan mencatat hanya hash-nya di kontrak PQ Notary di testnet Asentum — gratis, ditandatangani wallet-mu sendiri.");
    var stepTexts = [
      ["SHA-256 hash created on your device", "Hash SHA-256 dibuat di perangkat"],
      ["Waiting for wallet signature (Dilithium3)", "Menunggu tanda tangan wallet (Dilithium3)"],
      ["Fast confirmation from the Asentum network", "Konfirmasi cepat dari jaringan Asentum"],
      ["Final — stamp permanently recorded", "Final — cap tercatat permanen"]
    ];
    document.querySelectorAll("#progress .step").forEach(function(step, i){
      setNodeText(step, stepTexts[i][0], stepTexts[i][1]);
    });
    setNodeText(document.querySelector(".result-banner > span"),
      "Document stamped successfully", "Dokumen berhasil dicap");
    if (state.lastRec){
      $("certName").textContent = localName(state.lastRec);
      $("certTime").textContent = fmtTime(state.lastRec.timeDate);
      $("resultSub").textContent = t("recordedSub")(fmtTime(state.lastRec.timeDate), shortAddr(state.lastRec.tx));
      $("certStatus").textContent = (state.lastRec.final === false ? t("included") : t("final")) + " ✓";
    } else {
      $("resultSub").textContent = t("resultSubDefault");
    }
    setText("#downloadCertBtn", "Download certificate", "Unduh sertifikat");
    setText("#copyVerifyBtn", "Copy verification link", "Salin tautan verifikasi");
    setText("#againBtn", "Stamp another document", "Cap dokumen lain");

    /* verify panel */
    setText('label[for="verifyInput"]', "Paste the document hash", "Tempel hash dokumen");
    $("verifyInput").placeholder = pick(
      "64 hex characters",
      "64 karakter heksadesimal");
    setText("#panelVerify .note span",
      "Verification needs no wallet and no account. Have the original file? Stamp it again in the next tab — the same hash means the same document, byte for byte.",
      "Verifikasi tidak butuh wallet dan tidak butuh akun. Punya file aslinya? Cap ulang di tab sebelah — hash yang sama berarti dokumen yang sama, byte demi byte.");
    setText("#verifyBtn", "Check stamp", "Periksa cap");
    setText("#verifySampleBtn", "Try the latest stamp", "Coba cap terbaru");
    renderVerify();

    /* how it works */
    setText("#cara .sec-head h2", "Three steps, nothing uploaded", "Tiga langkah, tanpa unggah apa pun");
    setText("#cara .sec-head p",
      "A traditional notary keeps a copy of your document. PQ Notary keeps nothing but its fingerprint — and that fingerprint can’t be reversed into the document.",
      "Notaris klasik menyimpan salinan dokumenmu. PQ Notary tidak menyimpan apa-apa selain sidik jarinya — dan sidik jari itu tidak bisa dibalik menjadi dokumen.");
    setAllText("#cara .card h3", [
      ["Hash created on your device", "Hash dibuat di perangkatmu"],
      ["Stamped with Dilithium3", "Dicap dengan Dilithium3"],
      ["Anyone can verify", "Siapa pun bisa memeriksa"]
    ]);
    setAllHTML("#cara .card p", [
      ["Your browser computes the <b>SHA-256</b> of your file or text locally. Change a single letter and the hash changes completely. The original file is never sent anywhere.",
       "Browser menghitung <b>SHA-256</b> dari file atau teksmu secara lokal. Ubah satu huruf saja, hash-nya berubah total. File aslinya tidak pernah dikirim ke mana pun."],
      ["Your Asentum wallet signs that hash with <b>Dilithium3</b>, the NIST-standard post-quantum signature scheme — not ECDSA, which a quantum computer can break.",
       "Wallet Asentum-mu menandatangani hash itu dengan <b>Dilithium3</b>, skema tanda tangan post-quantum standar NIST — bukan ECDSA yang bisa dipecahkan komputer kuantum."],
      ["The stamp is permanently recorded on-chain with its timestamp. Share the certificate or verification link; verifiers don’t need to trust you — <b>they check the chain directly</b>.",
       "Cap tercatat permanen di chain beserta waktunya. Bagikan sertifikat atau tautan verifikasinya; pemeriksa tidak perlu percaya padamu — <b>mereka memeriksa chain-nya langsung</b>."]
    ]);

    /* why PQ */
    setText("#kenapa .sec-head h2", "Why post-quantum, and why now", "Kenapa harus post-quantum, kenapa sekarang");
    setText("#kenapa .sec-head p",
      "Proof that a document existed has to hold up for decades. A signature that’s safe today but forgeable by tomorrow’s quantum computer makes old stamps untrustworthy — an attacker could even forge backdated stamps. Dilithium3 closes that hole from day one.",
      "Bukti keberadaan dokumen harus awet puluhan tahun. Tanda tangan yang aman hari ini tapi bisa dipalsukan komputer kuantum besok membuat cap lama tidak lagi bisa dipercaya — penyerang bahkan bisa memalsukan cap bertanggal mundur. Dilithium3 menutup celah itu sejak hari pertama.");
    document.querySelector(".compare").setAttribute("aria-label", pick("Signature comparison", "Perbandingan tanda tangan"));
    setAllText(".compare th", [
      ["", ""],
      ["PQ Notary", "PQ Notary"],
      ["Ordinary stamp (ECDSA)", "Cap biasa (ECDSA)"]
    ]);
    var compareRows = [
      [["Quantum-resistant", "Tahan komputer kuantum"], ["Yes — Dilithium3", "Ya — Dilithium3"], ["No", "Tidak"]],
      [["File uploaded to a server", "File diunggah ke server"], ["Never", "Tidak pernah"], ["Often yes", "Sering kali ya"]],
      [["Verification without an account", "Verifikasi tanpa akun"], ["Public, forever", "Publik, selamanya"], ["Depends on the provider", "Tergantung penyedia"]],
      [["Timestamp proof", "Bukti waktu"], ["Asentum block time", "Waktu blok Asentum"], ["Provider’s server clock", "Jam server penyedia"]],
      [["If the provider shuts down", "Kalau penyedia tutup"], ["Stamp stays on-chain", "Cap tetap di chain"], ["Proof disappears with it", "Bukti ikut hilang"]]
    ];
    document.querySelectorAll(".compare tbody tr").forEach(function(row, i){
      row.querySelectorAll("td").forEach(function(cell, j){
        cell.textContent = pick(compareRows[i][j][0], compareRows[i][j][1]);
      });
    });
    var useItems = [
      [["Creative work & ideas", "Karya & ide"],
       ["Stamp a manuscript, design, or code before sharing it — a timestamped trail that this version was already in your hands.",
        "Cap naskah, desain, atau kode sebelum dibagikan — jejak waktu bahwa versi itu sudah ada di tanganmu."]],
      [["Contracts & agreements", "Kontrak & kesepakatan"],
       ["The final version both parties agreed to, locked in by its hash.",
        "Versi final yang disepakati kedua pihak, terkunci hash-nya."]],
      [["Photos & field evidence", "Foto & bukti lapangan"],
       ["Stamp photos of goods, locations, or events while they’re still fresh.",
        "Cap foto kondisi barang, lokasi, atau kejadian selagi masih segar."]],
      [["Research & notes", "Riset & catatan"],
       ["A timestamp trail for findings, datasets, and journals before publication.",
        "Jejak waktu untuk temuan, dataset, dan jurnal sebelum dipublikasikan."]]
    ];
    document.querySelectorAll(".use-list li").forEach(function(li, i){
      li.querySelector("b").textContent = pick(useItems[i][0][0], useItems[i][0][1]);
      li.querySelector("span span").textContent = pick(useItems[i][1][0], useItems[i][1][1]);
    });

    /* feed */
    setText("#terbaru .sec-head h2", "Latest stamps on the network", "Cap terbaru di jaringan");
    setText("#terbaru .sec-head p",
      "A public feed from the PQ Notary contract — hashes and timestamps are open, document contents stay private to their owners.",
      "Umpan publik dari kontrak PQ Notary — hash dan waktunya terbuka, isi dokumennya tetap rahasia pemiliknya.");
    setText(".feed-head b", "Stamp feed", "Umpan cap");
    setText(".feed-head span:last-of-type", "live from the contract", "live dari kontrak");
    renderFeed();

    /* FAQ */
    setText("#faq .sec-head h2", "Frequently asked", "Sering ditanyakan");
    var faqItems = [
      [["Is my file uploaded to a server?", "Apakah file saya diunggah ke server?"],
       ["<p>No. The SHA-256 hash is computed in your device’s browser, and only that 64-character hash is sent to the contract on Asentum. The document’s contents cannot be reconstructed from the hash.</p>",
        "<p>Tidak. Hash SHA-256 dihitung di browser perangkatmu, dan hanya hash 64 karakter itulah yang dikirim ke kontrak di Asentum. Dari hash, isi dokumen tidak bisa direkonstruksi.</p>"]],
      [["What exactly does this stamp prove?", "Apa yang sebenarnya dibuktikan cap ini?"],
       ["<p>That a document with exactly that hash existed no later than the time the stamp was recorded, and which wallet recorded it. The stamp doesn’t prove the document’s contents are true, and it isn’t a substitute for a notarial deed for formal legal purposes.</p>",
        "<p>Bahwa dokumen dengan hash persis itu sudah ada selambat-lambatnya pada waktu cap tercatat, dan wallet penanda tangan yang mencatatnya. Cap tidak membuktikan isi dokumen benar, dan bukan pengganti akta notaris untuk keperluan hukum formal.</p>"]],
      [["How do other people verify it?", "Bagaimana cara orang lain memverifikasi?"],
       ["<p>Share the certificate or its verification link. The verifier opens that link — or computes the original file’s hash themselves — and matches it against the on-chain record. No account, no wallet, no need to trust PQ Notary.</p>",
        "<p>Bagikan sertifikat atau tautan verifikasinya. Pemeriksa membuka tautan itu — atau menghitung hash file aslinya sendiri — lalu mencocokkannya dengan catatan di chain. Tanpa akun, tanpa wallet, tanpa percaya pada PQ Notary.</p>"]],
      [["Which wallet is used?", "Wallet apa yang dipakai?"],
       ["<p>An Asentum wallet through the official <span class=\"mono\">@asentum/connect</span> kit: on your phone via a six-digit code from the Telegram bot, on desktop via the extension. This page never asks for your seed phrase.</p>",
        "<p>Wallet Asentum lewat kit resmi <span class=\"mono\">@asentum/connect</span>: di HP melalui kode enam digit dari bot Telegram, di desktop melalui ekstensi. Seed phrase tidak pernah diminta halaman ini.</p>"]],
      [["Why Dilithium3, not an ordinary signature?", "Kenapa Dilithium3, bukan tanda tangan biasa?"],
       ["<p>Asentum uses Dilithium3, the post-quantum signature scheme standardized by NIST (ML-DSA). Proof that a document existed must stay trustworthy for decades; classical signatures risk being forged once quantum computers are strong enough — including forging old stamps.</p>",
        "<p>Asentum memakai Dilithium3, skema tanda tangan post-quantum yang distandardisasi NIST (ML-DSA). Bukti keberadaan dokumen harus bisa dipercaya puluhan tahun; tanda tangan klasik berisiko dipalsukan begitu komputer kuantum cukup kuat, termasuk memalsukan cap lama.</p>"]]
    ];
    document.querySelectorAll(".faq details").forEach(function(d, i){
      d.querySelector("summary").textContent = pick(faqItems[i][0][0], faqItems[i][0][1]);
      d.querySelector(".faq-body").innerHTML = pick(faqItems[i][1][0], faqItems[i][1][1]);
    });

    /* footer */
    setText("footer .foot-grid p",
      "Post-quantum document stamping on the Asentum blockchain. Local hash, Dilithium3 signature, public verification.",
      "Cap dokumen post-quantum di blockchain Asentum. Hash lokal, tanda tangan Dilithium3, verifikasi publik.");
    setNodeText(document.querySelector(".contract"), "Testnet contract", "Kontrak testnet");
    setAllText("footer h4", [
      ["PQ Notary", "PQ Notary"],
      ["Product", "Produk"],
      ["Open", "Terbuka"]
    ]);
    setAllText("footer .foot-grid a", [
      ["Stamp a document", "Cap dokumen"],
      ["Verify a stamp", "Verifikasi cap"],
      ["Latest stamps", "Cap terbaru"],
      ["Operator tools ↗", "Alat operator ↗"],
      ["Source code on GitHub ↗", "Kode sumber di GitHub ↗"],
      ["Asentum Workers ↗", "Asentum Workers ↗"],
      ["FAQ", "FAQ"]
    ]);
    setAllText(".foot-bottom span", [
      ["PQ Notary · built on the Asentum testnet", "PQ Notary · dibangun di Asentum testnet"],
      ["Your document stays yours — only its fingerprint is recorded.", "Dokumenmu tetap milikmu — yang tercatat hanya sidik jarinya."]
    ]);

  }
  function setTextIn(root, sel, en, id){
    var el = root.querySelector(sel);
    if (el) el.textContent = pick(en, id);
  }

  $("langEn").addEventListener("click", function(){ applyLang("en"); });
  $("langId").addEventListener("click", function(){ applyLang("id"); });
  applyLang("en");
  var m = location.hash.match(/verify=([0-9a-fA-F]{64})/);
  if (m){
    showPanel("verify");
    $("verifyInput").value = m[1].toLowerCase();
    doVerify();
    document.getElementById("cap").scrollIntoView();
  }
})();
