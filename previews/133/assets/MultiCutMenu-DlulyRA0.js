import{t as e}from"./MediaProcessor-BeamZxat.js";import{a as t,l as n,s as r}from"./Playlist-Fq_7P_C9.js";import{dt as i,mt as a,pt as o}from"./PlayerUIUpdates-CScUL0kl.js";import{t as s}from"./MenuJob-DVsnodmn.js";import{o as c,t as l}from"./PreviewPlayer-C4lUVsTQ.js";import{t as u}from"./Templates-DuKuTQ0b.js";u(`<!-- multicut: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- MultiCut Content Template -->
<template id="multicut-content-template">
    <div class="multicut-loading flex flex-col items-center justify-center p-xl text-muted"
        style="grid-column: 1 / -1;">
        <div class="spinner-md border-4 border-current border-t-transparent rounded-full w-8 h-8 animate-spin mb-sm">
        </div>
        <span>Loading video info...</span>
    </div>

    <div class="multicut-content hidden" style="display: contents;">
        <div class="modal-controls-panel">
            <button id="multicut-add-clip-btn" class="jellyjump-btn-large w-full mb-md">+ Add segment to remove</button>

            <div class="duration-display bg-tertiary p-sm rounded border border-border mb-md">
                <span class="text-xs text-secondary font-mono block mb-xs">REMAINING DURATION</span>
                <span class="multicut-total-duration text-accent font-bold text-lg">00:00:00</span>
            </div>

            <div id="multicut-clips-list" class="tool-cards-list">
            </div>
        </div>
    </div>
</template>
`);var d=class{static async init(u,d){let{modal:f,content:p}=t(`Multi-Cut`,`multicut-content-template`,r.multicut);if(!f)return;let m=p.querySelector(`.multicut-loading`),h=p.querySelector(`.multicut-content`),g=p.querySelector(`#multicut-clips-list`),_=p.querySelector(`#multicut-add-clip-btn`),v=p.querySelector(`.multicut-total-duration`),y=p.querySelector(`.multicut-btn`),b=p.querySelector(`.download-btn`),x=p.querySelector(`.error-message`);y.disabled=!0,await d.ensureMetadata(u);let S=0;u.duration&&typeof u.duration==`string`&&u.duration!==`--:--`&&(S=a(u.duration));let C=[],w=null,T=-1,E=()=>{},D=()=>Math.max(0,...C.map(e=>e.end)),O=()=>{E(C,S);let e=o(C,S).reduce((e,t)=>e+(t.end-t.start),0);v.textContent=i(e);let t=C.length>0&&e<.1;y.disabled=C.length===0||t,x.textContent=`This removes the whole video. Shorten or delete a segment.`,x.classList.toggle(`hidden`,!t),_.disabled=D()>=S-.1,_.title=_.disabled?`The last segment already reaches the end of the video`:``},k=()=>{g.innerHTML=C.map((e,t)=>`
                <div class="tool-card ${t===T?`active`:``}" data-index="${t}">
                    <div class="tool-card-header">
                        <span class="tool-card-title">Segment ${t+1}</span>
                        <button class="tool-card-remove" data-index="${t}">&times;</button>
                    </div>
                    <div class="tool-card-times">
                        <div class="tool-card-input">
                            <label>Start</label>
                            <input type="text" class="clip-start-input font-mono" data-index="${t}" value="${i(e.start)}">
                            <button class="clip-set-start-btn jellyjump-btn-small" data-index="${t}" title="Set the start to the current time">Start here</button>
                        </div>
                        <div class="tool-card-input">
                            <label>End</label>
                            <input type="text" class="clip-end-input font-mono" data-index="${t}" value="${i(e.end)}">
                            <button class="clip-set-end-btn jellyjump-btn-small" data-index="${t}" title="Set the end to the current time">End here</button>
                        </div>
                    </div>
                    <div class="tool-card-info">Duration: ${i(e.end-e.start)}</div>
                </div>
            `).join(``),g.querySelectorAll(`.tool-card-remove`).forEach(e=>{e.addEventListener(`click`,e=>{let t=parseInt(e.target.dataset.index);C.splice(t,1),T>=C.length&&(T=C.length-1),k(),O()})}),g.querySelectorAll(`.clip-start-input`).forEach(e=>{e.addEventListener(`change`,e=>{let t=parseInt(e.target.dataset.index),n=a(e.target.value);n!==null&&(C[t].start=Math.max(0,Math.min(n,C[t].end-1)),k(),O(),w&&t===T&&w.seek(C[t].start))})}),g.querySelectorAll(`.clip-end-input`).forEach(e=>{e.addEventListener(`change`,e=>{let t=parseInt(e.target.dataset.index),n=a(e.target.value);n!==null&&(C[t].end=Math.max(C[t].start+1,Math.min(n,S)),k(),O(),w&&t===T&&w.seek(C[t].end))})}),g.querySelectorAll(`.clip-set-start-btn`).forEach(e=>{e.addEventListener(`click`,e=>{let t=parseInt(e.target.dataset.index);w&&(C[t].start=Math.max(0,Math.min(w.currentTime,C[t].end-1)),k(),O())})}),g.querySelectorAll(`.clip-set-end-btn`).forEach(e=>{e.addEventListener(`click`,e=>{let t=parseInt(e.target.dataset.index);w&&(C[t].end=Math.max(C[t].start+1,Math.min(w.currentTime,S)),k(),O())})}),g.querySelectorAll(`.tool-card`).forEach(e=>{e.addEventListener(`click`,t=>{if(t.target.tagName===`INPUT`||t.target.tagName===`BUTTON`)return;let n=parseInt(e.dataset.index);T=n,k(),w&&w.seek(Math.max(0,C[n].start-2))})})};if(w=l(f,d),E=c(w,f),w){let e=e=>{if(C.length===0)return;let t=w.currentTime,n=[...C].sort((e,t)=>e.start-t.start),r=!1,i=S;for(let e of n){if(t>=e.start&&t<e.end){r=!0,i=e.end;break}if(e.start>t){i=e.start;break}}r&&i-t>.05&&w.seek(i)};w.on&&w.on(`timeupdate`,e),f.onCleanup(()=>{w.off&&w.off(`timeupdate`,e)})}m.classList.add(`hidden`),h.classList.remove(`hidden`),O(),_.addEventListener(`click`,()=>{let e=D(),t=Math.min(10,Math.max(1,S/4)),n={start:e,end:Math.min(e+t,S)};C.push(n),T=C.length-1,k(),O(),w&&w.seek(n.start)}),y.addEventListener(`click`,async()=>{C.length!==0&&(p.classList.add(`processing`),await s({name:`Multi-Cut`,subject:u.title,background:!0,modal:f,work:async({signal:t,onProgress:r})=>{let i=await n.getSourceBlob(u,()=>d.save()),a=o(C,S);if(a.length===0)throw Error(`No video remaining after removing all clips`);let s=(n,r)=>e.process({source:i,format:`mp4`,quality:100,trim:{start:n.start,end:n.end},onProgress:r,signal:t}),c;if(a.length===1)c=await s(a[0],r);else{let n=.8/a.length,i=[];for(let e=0;e<a.length;e++)i.push(await s(a[e],t=>r(e*n+t*n)));c=await e.merge({inputs:i,format:`mp4`,onProgress:e=>r(.8+e*.2),signal:t})}let l=a.reduce((e,t)=>e+(t.end-t.start),0);return{blob:c,remaining:l}},done:({blob:e,remaining:t})=>{let n=u.title.replace(/\.[^/.]+$/,``)+`-${C.length}-removed.mp4`,{url:r}=d.insertProcessedItem(u,e,n,{type:`video/mp4`,duration:i(t)});b.href=r,b.download=n,b.classList.remove(`hidden`)}}))})}};export{d as MultiCutMenu};
//# sourceMappingURL=MultiCutMenu-DlulyRA0.js.map