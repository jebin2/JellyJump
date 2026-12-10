import{t as e}from"./MediaProcessor-Cnf6oyYy.js";import{a as t,c as n,o as r,u as i}from"./Playlist-B1cxKL3Q.js";import{ft as a,pt as o,ut as s}from"./PlayerUIUpdates-Bwxuw4Ep.js";import{t as c}from"./MenuJob-DKt2tu5C.js";import{o as l,t as u}from"./PreviewPlayer-lziSFmtt.js";t(`<!-- multicut: loaded with its tool (ui/menus/core/Templates.js) -->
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
`);var d=class{static async init(t,d){let{modal:f,content:p}=r(`Multi-Cut`,`multicut-content-template`,n.multicut);if(!f)return;let m=p.querySelector(`.multicut-loading`),h=p.querySelector(`.multicut-content`),g=p.querySelector(`#multicut-clips-list`),_=p.querySelector(`#multicut-add-clip-btn`),v=p.querySelector(`.multicut-total-duration`),y=p.querySelector(`.multicut-btn`),b=p.querySelector(`.download-btn`),x=p.querySelector(`.error-message`);y.disabled=!0,await d.ensureMetadata(t);let S=0;t.duration&&typeof t.duration==`string`&&t.duration!==`--:--`&&(S=o(t.duration));let C=[],w=null,T=-1,E=()=>{},D=()=>Math.max(0,...C.map(e=>e.end)),O=()=>{E(C,S);let e=a(C,S).reduce((e,t)=>e+(t.end-t.start),0);v.textContent=s(e);let t=C.length>0&&e<.1;y.disabled=C.length===0||t,x.textContent=`This removes the whole video. Shorten or delete a segment.`,x.classList.toggle(`hidden`,!t),_.disabled=D()>=S-.1,_.title=_.disabled?`The last segment already reaches the end of the video`:``},k=()=>{g.innerHTML=C.map((e,t)=>`
                <div class="tool-card ${t===T?`active`:``}" data-index="${t}">
                    <div class="tool-card-header">
                        <span class="tool-card-title">Segment ${t+1}</span>
                        <button class="tool-card-remove" data-index="${t}">&times;</button>
                    </div>
                    <div class="tool-card-times">
                        <div class="tool-card-input">
                            <label>Start</label>
                            <input type="text" class="clip-start-input font-mono" data-index="${t}" value="${s(e.start)}">
                            <button class="clip-set-start-btn jellyjump-btn-small" data-index="${t}" title="Set the start to the current time">Start here</button>
                        </div>
                        <div class="tool-card-input">
                            <label>End</label>
                            <input type="text" class="clip-end-input font-mono" data-index="${t}" value="${s(e.end)}">
                            <button class="clip-set-end-btn jellyjump-btn-small" data-index="${t}" title="Set the end to the current time">End here</button>
                        </div>
                    </div>
                    <div class="tool-card-info">Duration: ${s(e.end-e.start)}</div>
                </div>
            `).join(``),g.querySelectorAll(`.tool-card-remove`).forEach(e=>{e.addEventListener(`click`,e=>{let t=parseInt(e.target.dataset.index);C.splice(t,1),T>=C.length&&(T=C.length-1),k(),O()})}),g.querySelectorAll(`.clip-start-input`).forEach(e=>{e.addEventListener(`change`,e=>{let t=parseInt(e.target.dataset.index),n=o(e.target.value);n!==null&&(C[t].start=Math.max(0,Math.min(n,C[t].end-1)),k(),O(),w&&t===T&&w.seek(C[t].start))})}),g.querySelectorAll(`.clip-end-input`).forEach(e=>{e.addEventListener(`change`,e=>{let t=parseInt(e.target.dataset.index),n=o(e.target.value);n!==null&&(C[t].end=Math.max(C[t].start+1,Math.min(n,S)),k(),O(),w&&t===T&&w.seek(C[t].end))})}),g.querySelectorAll(`.clip-set-start-btn`).forEach(e=>{e.addEventListener(`click`,e=>{let t=parseInt(e.target.dataset.index);w&&(C[t].start=Math.max(0,Math.min(w.currentTime,C[t].end-1)),k(),O())})}),g.querySelectorAll(`.clip-set-end-btn`).forEach(e=>{e.addEventListener(`click`,e=>{let t=parseInt(e.target.dataset.index);w&&(C[t].end=Math.max(C[t].start+1,Math.min(w.currentTime,S)),k(),O())})}),g.querySelectorAll(`.tool-card`).forEach(e=>{e.addEventListener(`click`,t=>{if(t.target.tagName===`INPUT`||t.target.tagName===`BUTTON`)return;let n=parseInt(e.dataset.index);T=n,k(),w&&w.seek(Math.max(0,C[n].start-2))})})};if(w=u(f,d),E=l(w,f),w){let e=e=>{if(C.length===0)return;let t=w.currentTime,n=[...C].sort((e,t)=>e.start-t.start),r=!1,i=S;for(let e of n){if(t>=e.start&&t<e.end){r=!0,i=e.end;break}if(e.start>t){i=e.start;break}}r&&i-t>.05&&w.seek(i)};w.on&&w.on(`timeupdate`,e),f.onCleanup(()=>{w.off&&w.off(`timeupdate`,e)})}m.classList.add(`hidden`),h.classList.remove(`hidden`),O(),_.addEventListener(`click`,()=>{let e=D(),t=Math.min(10,Math.max(1,S/4)),n={start:e,end:Math.min(e+t,S)};C.push(n),T=C.length-1,k(),O(),w&&w.seek(n.start)}),y.addEventListener(`click`,async()=>{C.length!==0&&(p.classList.add(`processing`),await c({name:`Multi-Cut`,subject:t.title,background:!0,modal:f,work:async({signal:n,onProgress:r})=>{let o=await i.getSourceBlob(t,()=>d.save()),s=a(C,S);if(s.length===0)throw Error(`No video remaining after removing all clips`);let c=(t,r)=>e.process({source:o,format:`mp4`,quality:100,trim:{start:t.start,end:t.end},onProgress:r,signal:n}),l;if(s.length===1)l=await c(s[0],r);else{let t=.8/s.length,i=[];for(let e=0;e<s.length;e++)i.push(await c(s[e],n=>r(e*t+n*t)));l=await e.merge({inputs:i,format:`mp4`,onProgress:e=>r(.8+e*.2),signal:n})}let u=s.reduce((e,t)=>e+(t.end-t.start),0);return{blob:l,remaining:u}},done:({blob:e,remaining:n})=>{let r=t.title.replace(/\.[^/.]+$/,``)+`-${C.length}-removed.mp4`,{url:i}=d.insertProcessedItem(t,e,r,{type:`video/mp4`,duration:s(n)});b.href=i,b.download=r,b.classList.remove(`hidden`)}}))})}};export{d as MultiCutMenu};
//# sourceMappingURL=MultiCutMenu-CUFQjmyg.js.map