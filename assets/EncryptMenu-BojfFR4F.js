const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./MediaProcessor-CBStNK51.js","./rolldown-runtime-CEoa-xHZ.js","./Logger-DFpxZSRl.js","./StreamDetector-DDAZSQgn.js","./ErrorReporter-BYwl4_Fa.js","./ErrorReporter-CkkKVcRy.css","./preload-helper-qai7ov5E.js","./preload-helper-B8YEJJ5A.css","./html-BLzzGjX8.js","./Modal-BBUHpJFi.js","./MetadataService-BEbKu-UC.js","./OverlayCompositor-7Xz7Wsx3.js","./SubtitleConverter-DGtgNNM5.js"])))=>i.map(i=>d[i]);
import{t as e}from"./Logger-DFpxZSRl.js";import{c as t,i as n,l as r,o as i,s as a}from"./Playlist-aJdgSW1v.js";import{t as o}from"./MenuJob-B5xrOnfD.js";import{r as s}from"./ErrorReporter-BYwl4_Fa.js";import{t as c}from"./Templates-DuKuTQ0b.js";import{t as l}from"./preload-helper-qai7ov5E.js";c(`<!-- encrypt: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Encrypt/Decrypt Content Template -->
<template id="encrypt-content-template">
    <!-- Mode Toggle -->
    <div class="encrypt-mode-section mb-lg">
        <label class="toggle-switch encrypt-mode-toggle">
            <span class="toggle-label label-left">Encrypt</span>
            <input type="checkbox" class="encrypt-mode-checkbox">
            <span class="toggle-slider"></span>
            <span class="toggle-label label-right">Decrypt</span>
        </label>
    </div>

    <!-- Password Input -->
    <div class="encrypt-password-section mb-md">
        <label class="text-secondary text-sm font-mono mb-sm block">PASSWORD:</label>
        <input type="password" class="encrypt-password jellyjump-input w-full" placeholder="Enter password"
            autocomplete="off">
    </div>

    <!-- Confirm Password (encrypt only) -->
    <div class="encrypt-confirm-section mb-md">
        <label class="text-secondary text-sm font-mono mb-sm block">CONFIRM PASSWORD:</label>
        <input type="password" class="encrypt-confirm jellyjump-input w-full" placeholder="Confirm password"
            autocomplete="off">
    </div>

    <!-- Password Hint (encrypt only) -->
    <div class="encrypt-hint-section mb-md">
        <label class="text-secondary text-sm font-mono mb-sm block">HINT (optional):</label>
        <input type="text" class="encrypt-hint jellyjump-input w-full" placeholder="Password hint" autocomplete="off"
            maxlength="200">
    </div>

    <!-- Hint Display (decrypt only, shown if hint exists) -->
    <div class="encrypt-hint-display hidden mb-md">
        <span class="text-secondary text-sm font-mono">HINT:</span>
        <span class="encrypt-hint-value text-sm" style="color: var(--accent-primary); margin-left: 6px;"></span>
    </div>

    <!-- Protection mode (auto-selected by file size, encrypt only) -->
    <div class="encrypt-platform-section mb-md">
        <div class="flex items-center gap-sm mb-xs">
            <span class="encrypt-platform-label text-xs font-mono" style="color:var(--accent-primary);letter-spacing:0.05em;">RE-ENCODING RESISTANT</span>
        </div>
        <p class="encrypt-platform-info text-xs text-secondary">
            Encrypted data is embedded in the carrier video's picture —
            survives platform re-encoding (Twitter, YouTube, Telegram, etc).<br>
            Estimated output length:
            <span class="encrypt-platform-duration font-mono" style="color:var(--accent-primary);">—</span>.
            Larger files produce longer videos.
        </p>
    </div>

    <!-- Info -->
    <div class="encrypt-info text-xs text-secondary">
        <p class="encrypt-info-text"></p>
        <p class="mt-xs" style="opacity:0.7;">No password recovery — remember your password.</p>
    </div>
</template>
`);var u=8,d=class{static async init(c,d){e.log(`Opening Encrypt Modal`);let{modal:f,content:p}=n(`Encrypt / Decrypt`,`encrypt-content-template`,i.encrypt,{maxWidth:`500px`});if(!f)return;let m=p.querySelector(`.encrypt-btn`),h=p.querySelector(`.error-message`);m&&(m.disabled=!0);let g=p.querySelector(`.encrypt-mode-checkbox`),_=p.querySelector(`.encrypt-password`),v=p.querySelector(`.encrypt-confirm`),y=p.querySelector(`.encrypt-confirm-section`),b=p.querySelector(`.encrypt-hint`),x=p.querySelector(`.encrypt-hint-section`),S=p.querySelector(`.encrypt-hint-display`),C=p.querySelector(`.encrypt-hint-value`),w=p.querySelector(`.encrypt-info-text`),T=p.querySelector(`.action-icon-use`),E=p.querySelector(`.encrypt-platform-section`),D=p.querySelector(`.encrypt-platform-label`),O=p.querySelector(`.encrypt-platform-info`),k=`encrypt`,A=null,j=null,M=()=>j?.size??c.fileSize??0,N=()=>M()>r.IN_RAM_PAYLOAD_LIMIT,P=typeof window<`u`&&`showSaveFilePicker`in window,F=()=>{if(E&&(E.style.display=k===`encrypt`?``:`none`,k===`encrypt`&&M())){if(N()&&!P){let e=Math.floor(r.IN_RAM_PAYLOAD_LIMIT/1048576);D&&(D.textContent=`FILE TOO LARGE`),O&&(O.textContent=`Files over ~${e} MB need to stream to disk, which this browser doesn't support. Use the desktop app or a Chromium-based browser.`),m&&(m.disabled=!0)}else if(N())m&&(m.disabled=!1),D&&(D.textContent=`RE-ENCODING RESISTANT (STREAMED)`),O&&(O.textContent=`This file is large — you'll pick a save location and the encrypted carrier video is written straight to disk. Note the carrier is much longer/larger than the original.`);else{m&&(m.disabled=!1),D&&(D.textContent=`RE-ENCODING RESISTANT`),O&&(O.innerHTML=`Encrypted data is embedded in the carrier video's picture — survives platform re-encoding (Twitter, YouTube, Telegram, etc).<br>Estimated output length: <span class="encrypt-platform-duration font-mono" style="color:var(--accent-primary);">—</span>.`);let e=E.querySelector(`.encrypt-platform-duration`);if(e){let t=r.estimatedDuration(M()),n=Math.floor(t/60),i=Math.round(t%60);e.textContent=n>0?`~${n}m ${i}s`:`~${i}s`}}}},I=()=>{k===`encrypt`?(y.classList.remove(`hidden`),x.classList.remove(`hidden`),S.classList.add(`hidden`),E&&(E.style.display=``),a(m,`Encrypt`),T&&T.setAttribute(`href`,`assets/icons/sprite.svg#icon-lock`),w.textContent=`Encrypts the file into a carrier MP4. External players (VLC, YouTube, etc) show an encrypted banner — only the correct password restores the original.`):(y.classList.add(`hidden`),x.classList.add(`hidden`),E&&(E.style.display=`none`),a(m,`Decrypt`),T&&T.setAttribute(`href`,`assets/icons/sprite.svg#icon-lock-open`),w.textContent=`Decrypts a previously encrypted file. Enter the same password used to encrypt it.`,A&&A.hint?(C.textContent=A.hint,S.classList.remove(`hidden`)):S.classList.add(`hidden`))};g.addEventListener(`change`,()=>{k=g.checked?`decrypt`:`encrypt`,I(),h.classList.add(`hidden`)});try{let n=await t.sourceForReading(c,()=>d.save());typeof n==`string`&&n.startsWith(`blob:`)&&(j=await(await fetch(n)).blob()),A=await r.readMetadata(n),A&&(e.log(`[EncryptMenu] Detected JJC4 file`),g.checked=!0,k=`decrypt`)}catch(t){e.log(`[EncryptMenu] Could not read metadata: ${t.message}`)}m&&(m.disabled=!1),I(),F(),m.addEventListener(`click`,async()=>{let n=_.value;if(!n){h.textContent=`Please enter a password.`,h.classList.remove(`hidden`);return}if(k===`encrypt`&&n.length<u){h.textContent=`Use at least ${u} characters. A few unrelated words are best.`,h.classList.remove(`hidden`);return}if(k===`encrypt`&&n!==v.value){h.textContent=`Passwords do not match.`,h.classList.remove(`hidden`);return}h.classList.add(`hidden`);let r=k,i=r===`encrypt`?`Encrypt`:`Decrypt`,a=c.title.replace(/\.[^/.]+$/,``)+`-encrypted.mp4`,p=null;if(r===`encrypt`&&N())try{p=await window.showSaveFilePicker({suggestedName:a,types:[{description:`MP4 video`,accept:{"video/mp4":[`.mp4`]}}]})}catch(t){t?.name!==`AbortError`&&e.error(`Save picker failed:`,t);return}let m=b.value.trim()||void 0,g=e=>!Number.isFinite(e)||e<0?``:e>=3600?`${Math.floor(e/3600)}h ${Math.round(e%3600/60)}m`:e>=60?`${Math.floor(e/60)}m ${Math.round(e%60)}s`:`${Math.max(1,Math.round(e))}s`;o({name:i,subject:c.title,background:!0,modal:f,work:async({signal:e,onProgress:o})=>{let s=j||await t.getSourceBlob(c,()=>d.save()),u=(e,t)=>{let n=t?.etaSec===void 0?``:g(t.etaSec);o(e,n?`${n} left · ${Math.round(t.fps)} fps`:`${i}ing…`)},{MediaProcessor:f}=await l(async()=>{let{MediaProcessor:e}=await import(`./MediaProcessor-CBStNK51.js`).then(e=>e.n);return{MediaProcessor:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12]),import.meta.url);if(r===`encrypt`){let t=await f.encryptPlatform(s,n,{filename:c.title,mimeType:s.type||c.type||`video/mp4`,hint:m,onProgress:u,signal:e,...p?{fileHandle:p}:{}});return{blob:p?null:t,filename:a}}let h=await f.decryptPlatform(s,n,u,e);return{blob:h.blob,filename:h.metadata.name||c.title.replace(/\.[^/.]+$/,``)+`-decrypted`}},done:({blob:e,filename:t})=>{e?d.insertProcessedItem(c,e,t):s.show(`Encrypted and saved to “${t}”.`,5e3)}})})}};export{d as EncryptMenu};
//# sourceMappingURL=EncryptMenu-BojfFR4F.js.map