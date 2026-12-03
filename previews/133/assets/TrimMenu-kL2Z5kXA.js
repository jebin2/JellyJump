import{t as e}from"./MediaProcessor-BeamZxat.js";import{a as t,i as n,l as r,s as i}from"./Playlist-Fq_7P_C9.js";import{dt as a,mt as o}from"./PlayerUIUpdates-CScUL0kl.js";import{t as s}from"./MenuJob-DVsnodmn.js";import{a as c,t as l}from"./PreviewPlayer-C4lUVsTQ.js";import{t as u}from"./Templates-DuKuTQ0b.js";u(`<!-- trim: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Trim Content Template -->
<template id="trim-content-template">
    <!-- Loading State -->
    <div class="trim-loading flex flex-col items-center justify-center p-xl text-muted" style="grid-column: 1 / -1;">
        <div class="spinner-md border-4 border-current border-t-transparent rounded-full w-8 h-8 animate-spin mb-sm">
        </div>
        <span>Loading video info...</span>
    </div>

    <div class="trim-content hidden" style="display: contents;">
        <!-- Right Panel: Inputs -->
        <div class="modal-controls-panel">
            <div class="tool-card">
                <div class="tool-card-times">
                    <div class="tool-card-input">
                        <label>Start</label>
                        <input type="text" id="trim-start-input" class="mb-input font-mono" placeholder="0:00.000">
                        <button id="trim-set-start-btn" class="jellyjump-btn-small" title="Set the start to the current time">Start here</button>
                    </div>
                    <div class="tool-card-input">
                        <label>End</label>
                        <input type="text" id="trim-end-input" class="mb-input font-mono" placeholder="0:00.000">
                        <button id="trim-set-end-btn" class="jellyjump-btn-small" title="Set the end to the current time">End here</button>
                    </div>
                </div>
                <div class="tool-card-info">Duration: <span class="trim-duration">00:00:00</span></div>
                <label class="checkbox-option mt-sm" title="Skip re-encoding. The cut is exact either way; this just avoids rebuilding the picture.">
                    <input type="checkbox" id="trim-lossless-toggle">
                    <span class="checkbox-label text-sm">⚡ Lossless (fast, no re-encoding)</span>
                </label>
            </div>
        </div>
    </div>
</template>
`);var d=class{static async init(u,d){let{modal:f,content:p}=t(`Cut`,`trim-content-template`,i.trim);if(!f)return;let m=p.querySelector(`.trim-loading`),h=p.querySelector(`.trim-content`),g=p.querySelector(`#trim-start-input`),_=p.querySelector(`#trim-end-input`),v=p.querySelector(`#trim-set-start-btn`),y=p.querySelector(`#trim-set-end-btn`),b=p.querySelector(`.trim-duration`),x=p.querySelector(`#trim-lossless-toggle`),S=p.querySelector(`.trim-btn`),C=p.querySelector(`.download-btn`),w=p.querySelector(`.error-message`),T=n(u);T&&x?.closest(`label`)?.classList.add(`hidden`),S.disabled=!0,await d.ensureMetadata(u);let E=0;u.duration&&typeof u.duration==`string`&&u.duration!==`--:--`&&(E=o(u.duration)),g.value=a(0),_.value=a(E),b.textContent=a(E);let D=0,O=E,k=l(f,d);m.classList.add(`hidden`),h.classList.remove(`hidden`),S.disabled=!1;let A=()=>{document.activeElement!==g&&(g.value=a(D)),document.activeElement!==_&&(_.value=a(O));let e=Math.max(0,O-D);b.textContent=a(e),c(k,D,O);let t=D<O&&O-D>=1;S.disabled=!t,t?w.classList.add(`hidden`):(D>=O?w.textContent=`Start time must be before end time.`:O-D<1&&(w.textContent=`Duration must be at least 1 second.`),w.classList.remove(`hidden`))};A(),g.onchange=e=>{let t=o(e.target.value);t===null?A():(D=Math.max(0,Math.min(t,E)),A(),k&&k.seek(D))},_.onchange=e=>{let t=o(e.target.value);t===null?A():(O=Math.max(0,Math.min(t,E)),A(),k&&k.seek(O))},v.onclick=()=>{k&&(D=k.currentTime,A())},y.onclick=()=>{k&&(O=k.currentTime,A())},S.addEventListener(`click`,async()=>{p.classList.add(`processing`),await s({name:`Cut`,subject:u.title,background:!0,modal:f,work:async({signal:t,onProgress:n})=>{let i=await r.getSourceBlob(u,()=>d.save()),a={start:D,end:O};return T||x?.checked?e.losslessTrim({source:i,trim:a,onProgress:n,signal:t}):e.process({source:i,format:`mp4`,quality:100,trim:a,onProgress:n,signal:t})},done:e=>{let t=T?`m4a`:`mp4`,n=u.title.replace(/\.[^/.]+$/,``)+`-trimmed-${Math.round(D)}-${Math.round(O)}.${t}`,{url:r}=d.insertProcessedItem(u,e,n,{type:T?`audio/mp4`:`video/${t}`,...T&&{mediaType:`audio`,extra:{isAudio:!0}},duration:a(O-D)});C.href=r,C.download=n,C.classList.remove(`hidden`)}})})}};export{d as TrimMenu};
//# sourceMappingURL=TrimMenu-kL2Z5kXA.js.map