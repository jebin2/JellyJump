import{r as e}from"./JobQueue-CR5Z2PfM.js";import{t}from"./MediaProcessor-ny42UiVt.js";import{ct as n}from"./PlayerUIUpdates-DXiXODSo.js";import{t as r}from"./MenuJob-CbmFPqgw.js";import{a as i,i as a}from"./Playlist-TY1-8pFQ.js";i(`<!-- combine-av: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Combine Audio/Video Modal Content Template -->
<template id="combine-av-modal-content-template">
    <div class="combine-av-container">
        <div class="combine-empty-state hidden text-center p-md text-muted text-sm italic mb-md">
            Need at least one video file and a second file to pull audio from.
        </div>

        <div class="flex flex-col gap-md">
            <div class="flex flex-col gap-xs">
                <div class="text-xs text-secondary font-mono uppercase">Video From</div>
                <select class="mb-select w-full combine-video-select" aria-label="Video from"></select>
            </div>

            <div class="flex flex-col gap-xs">
                <div class="text-xs text-secondary font-mono uppercase">Audio From</div>
                <select class="mb-select w-full combine-audio-select" aria-label="Audio from"></select>
            </div>

            <div class="flex flex-col gap-xs">
                <div class="text-xs text-secondary font-mono uppercase">Output Format</div>
                <select class="mb-select w-full combine-format-select" aria-label="Output format">
                    <option value="mp4">MP4</option>
                    <option value="webm">WebM</option>
                    <option value="mov">MOV</option>
                </select>
            </div>
        </div>
    </div>
</template>

<!-- Combine Audio/Video Modal Footer Template -->
<template id="combine-av-modal-footer-template">
    <div class="flex-between w-full h-full gap-md items-center">
        <div class="flex-1 flex items-center">
            <div class="progress-section hidden flex items-center gap-sm w-full">
                <div
                    class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin text-primary">
                </div>
                <span class="progress-status text-sm font-mono text-secondary">Combining...</span>
                <span class="progress-percentage text-sm font-bold text-accent">0%</span>
            </div>
            <div class="error-message hidden text-danger text-sm font-bold"></div>
            <div class="success-message hidden text-success text-sm font-bold flex items-center gap-xs">
                <svg width="14" height="14" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-check"></use>
                </svg>
                <span>Added to playlist</span>
            </div>
        </div>

        <div class="action-buttons flex gap-sm flex-shrink-0">
            <a href="#" class="btn jellyjump-btn-small hidden download-btn" title="Download" aria-label="Download"
                download>
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-download"></use>
                </svg>
            </a>
            <button class="btn jellyjump-btn-small flex-center gap-xs combine-btn" title="Combine" aria-label="Combine" disabled>
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-audio"></use>
                </svg>
                <span>Combine</span>
            </button>
        </div>
    </div>
</template>
`);var o=class{static async init(i){let o=document.getElementById(`combine-av-modal-content-template`),s=document.getElementById(`combine-av-modal-footer-template`);if(!o||!s)return;let c=new e({maxWidth:`520px`});c.setTitle(`Combine Audio/Video`),c.setBody(o.content.cloneNode(!0)),c.setFooter(s.content.cloneNode(!0));let l=c.modal,u=l.querySelector(`.combine-video-select`),d=l.querySelector(`.combine-audio-select`),f=l.querySelector(`.combine-format-select`),p=l.querySelector(`.combine-btn`),m=l.querySelector(`.error-message`),h=l.querySelector(`.combine-empty-state`),g=e=>!(e.isStream||e.isLive||e.isYouTube||/\.gif$/i.test(e.title||``)||e.url&&(e.url.includes(`.m3u8`)||e.url.includes(`/hls/`))),_=e=>!(!g(e)||a(e)||(e.type||e.mimeType||e.fileType||``).startsWith(`audio`)),v=i.items.filter(g),y=i.items.filter(_),b=v.length>=2&&y.length>0;h.classList.toggle(`hidden`,b),p.disabled=!b;let x=(e,t)=>{e.innerHTML=``,t.forEach((t,n)=>{let r=document.createElement(`option`);r.value=String(n),r.textContent=t.path||t.title,e.appendChild(r)})};x(u,y),x(d,v);let S=y.indexOf(i.items[i.activeIndex]);S>=0&&(u.value=String(S));let C=y[parseInt(u.value,10)],w=v.find(e=>e!==C&&!y.includes(e))??v.find(e=>e!==C);w&&(d.value=String(v.indexOf(w))),c.open(),p.addEventListener(`click`,async()=>{let e=y[parseInt(u.value,10)],a=v[parseInt(d.value,10)];if(!e||!a)return;if(e===a){m.textContent=`Choose two different files.`,m.classList.remove(`hidden`);return}let o=f.value;p.disabled=!0,p.innerHTML=`<span class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin mr-xs"></span> Combining...`,(await r({name:`Combine A/V`,subject:e.title,background:!0,modal:c,work:async({signal:r,onProgress:s})=>{let c=await n.getSourceBlob(e,()=>i.save()),l=await n.getSourceBlob(a,()=>i.save());return t.combineAudioVideo({videoSource:c,audioSource:l,format:o,onProgress:s,signal:r})},done:async t=>{let n=e,r=`combined-${new Date().toISOString().replace(/[:.]/g,`-`)}.${o}`,a=n?.path||n?.title||``,s=a.includes(`/`)?a.substring(0,a.lastIndexOf(`/`)):``,{item:c}=i.insertProcessedItem(n,t,r,{type:`video/${o}`,duration:null,extra:{path:s?`${s}/${r}`:r}});await i.ensureMetadata(c)}})).ok||(p.disabled=!1,p.innerHTML=`<span class="mr-xs">Combine</span><svg width="16" height="16" fill="currentColor"><use href="assets/icons/sprite.svg#icon-audio"></use></svg>`)})}};export{o as CombineAVMenu};
//# sourceMappingURL=CombineAVMenu-CfcNZbLW.js.map