import{t as e}from"./Logger-37kdk1PB.js";import{t}from"./Modal-DwvK0wkI.js";import{t as n}from"./MediaProcessor-BWqBK0e_.js";import{i as r,l as i}from"./Playlist-CDHE94aI.js";import{t as a}from"./MenuJob-Cga-YCgO.js";import{t as o}from"./MoveButtons-OffUbaI8.js";import{r as s}from"./ErrorReporter-DCCkVskx.js";import{t as c}from"./Templates-DuKuTQ0b.js";c(`<!-- merge: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Merge Modal Content Template -->
<template id="merge-modal-content-template">
    <div class="merge-container">
        <!-- Two-Column Grid for Video Selection -->
        <div class="merge-grid-container">
            <!-- Left Column: Available Videos -->
            <div class="available-videos-section available-section">
                <h4 class="text-sm font-bold mb-sm flex-between section-header">
                    <span>Available Videos</span>
                    <span class="text-xs text-muted selection-count">0 selected</span>
                </h4>
                <div
                    class="available-list overflow-y-auto flex-1 border border-border rounded bg-secondary p-xs scroll-list">
                    <!-- Items injected here -->
                    <div class="empty-state text-center p-md text-muted text-sm italic">No videos available</div>
                </div>
            </div>

            <!-- Right Column: Selected Videos (Order) -->
            <div class="selected-videos-section selected-section">
                <h4 class="text-sm font-bold mb-sm section-header">
                    Merge Order</h4>
                <div
                    class="selected-list overflow-y-auto flex-1 border border-border rounded bg-secondary p-xs scroll-list">
                    <!-- Selected items injected here -->
                    <div
                        class="empty-selection-state text-center p-md text-muted text-sm italic h-full flex items-center justify-center">
                        Pick videos from the list to merge
                    </div>
                </div>
            </div>
        </div>

        <!-- Merge Options (Outside Grid) -->
        <div class="merge-options">
            <!-- Merge Options (Flex Single Line) -->
            <div class="merge-options flex gap-lg items-end mb-md w-full">
                <!-- Target Resolution -->
                <div class="resolution-options flex flex-col gap-xs" style="flex: 3;">
                    <div class="text-xs text-secondary font-mono uppercase text-nowrap">Target Resolution</div>
                    <div class="flex items-center gap-xs">
                        <input type="number" id="merge-width" aria-label="Width"
                            class="mb-input font-mono text-center w-full p-1 box-border" placeholder="W" min="128"
                            max="7680" step="2" style="height: 36px;">
                        <span class="text-secondary font-bold select-none">&times;</span>
                        <input type="number" id="merge-height" aria-label="Height"
                            class="mb-input font-mono text-center w-full p-1 box-border" placeholder="H" min="128"
                            max="7680" step="2" style="height: 36px;">
                    </div>
                    <div class="text-[10px] text-muted truncate max-w-[200px] min-h-[15px]">
                        <span class="max-resolution-hint">Detecting...</span>
                    </div>
                </div>

                <!-- Scale Mode -->
                <div class="scale-options flex flex-col gap-xs" style="flex: 3;">
                    <div class="text-xs text-secondary font-mono uppercase text-nowrap">Scale Mode</div>
                    <select class="mb-select w-full text-sm scale-select box-border" aria-label="Scale mode" style="height: 36px; padding: 0 8px;">
                        <option value="proportional">Scale Proportionally</option>
                        <option value="center">Keep Original Size</option>
                        <option value="fill">Scale to Fill</option>
                    </select>
                </div>

                <!-- Background Color -->
                <div class="bg-color-options flex flex-col gap-xs" style="flex: 1;">
                    <div class="text-xs text-secondary font-mono uppercase text-nowrap">Bg Color</div>
                    <div class="flex items-center">
                        <input type="color" id="merge-bg-color"
                            class="w-full rounded border border-border cursor-pointer p-0 box-border" value="#000000"
                            title="Background Color" style="height: 36px;">
                    </div>
                </div>
            </div>

            <!-- Options -->

        </div>
    </div>

    <!-- Progress Section (Hidden by default) -->

</template>

<!-- Merge Modal Footer Template -->
<template id="merge-modal-footer-template">
    <div class="flex-between w-full h-full gap-md items-center">
        <!-- Progress & Messages (Left) -->
        <div class="flex-1 flex items-center">
            <div class="progress-section hidden flex items-center gap-sm w-full">
                <div
                    class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin text-primary">
                </div>
                <span class="progress-status text-sm font-mono text-secondary">Merging...</span>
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

        <!-- Action Buttons (Right) -->
        <div class="action-buttons flex gap-sm flex-shrink-0">
            <a href="#" class="btn jellyjump-btn-small hidden download-btn" title="Download" aria-label="Download"
                download>
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-download"></use>
                </svg>
            </a>
            <button class="btn jellyjump-btn-small flex-center gap-xs merge-btn" title="Merge" aria-label="Merge" disabled>
                <svg width="16" height="16" fill="currentColor">
                    <use href="assets/icons/sprite.svg#icon-copy"></use>
                </svg>
                <span>Merge</span>
            </button>
        </div>
    </div>
</template>

<!-- Merge Item Template -->
<template id="merge-item-template">
    <div class="merge-item flex items-center gap-sm p-xs rounded hover:bg-tertiary cursor-pointer border border-transparent mb-xs"
        draggable="true">
        <div class="item-info flex-1 merge-item__info">
            <div class="item-title text-sm font-bold merge-item__title"></div>
            <div class="item-meta text-xs text-muted">
                <span class="item-dur"></span>
            </div>
        </div>
        <button class="remove-item-btn text-muted hover:text-danger merge-item__remove" title="Remove" aria-label="Remove">
            &times;
        </button>
    </div>
</template>
`);var l=class{static async init(c,l){let u=document.getElementById(`merge-modal-content-template`),d=document.getElementById(`merge-modal-footer-template`),f=document.getElementById(`merge-item-template`);if(!u||!d||!f)return;let p=new t({maxWidth:`900px`});p.setTitle(`Merge Videos`),p.setBody(u.content.cloneNode(!0)),p.setFooter(d.content.cloneNode(!0));let m=p.modal,h=m.querySelector(`.available-list`),g=m.querySelector(`.selected-list`),_=m.querySelector(`.merge-btn`),v=m.querySelector(`.selection-count`),y=m.querySelector(`.empty-selection-state`),b=m.querySelector(`#merge-width`),x=m.querySelector(`#merge-height`),S=m.querySelector(`.max-resolution-hint`),C=m.querySelector(`.scale-select`),w=m.querySelector(`#merge-bg-color`),T=[],E=async()=>{if(T.length===0){b.value=``,x.value=``,S.textContent=`Select videos to detect resolution`;return}S.textContent=`Detecting resolution...`;let e=0,t=0;for(let n of T)n.videoInfo?await l.ensureMetadata(n):(n.duration=`Loading...`,j(),await l.ensureMetadata(n),j()),n.videoInfo&&(e=Math.max(e,n.videoInfo.width),t=Math.max(t,n.videoInfo.height));e>0&&t>0?(b.value=Math.ceil(e/2)*2,x.value=Math.ceil(t/2)*2,S.textContent=`Max detected: ${e}×${t}`):S.textContent=`Could not detect resolution`},D=async()=>{v.textContent=`${T.length} selected`,T.length>=2?_.removeAttribute(`disabled`):_.setAttribute(`disabled`,`true`),T.length>0?y.classList.add(`hidden`):y.classList.remove(`hidden`),await E()},O=e=>{if(e.isStream||e.isLive||e.url&&(e.url.includes(`.m3u8`)||e.url.includes(`/hls/`))||r(e)||/\.gif$/i.test(e.title||``))return!1;let t=e.type||e.mimeType||e.fileType||``;if(t.startsWith(`video`))return!0;if(t.startsWith(`audio`))return!1;let n=e.title||e.path||e.url||``,i=/\.(mp4|webm|mov|avi|mkv|m4v|flv|wmv|ogv)$/i,a=/\.(mp3|wav|flac|aac|ogg|m4a|opus|wma)$/i;if(i.test(n))return!0;if(a.test(n))return!1;if(e.file&&e.file.type){if(e.file.type.startsWith(`video`))return!0;if(e.file.type.startsWith(`audio`))return!1}return!0},k=()=>{h.innerHTML=``;let e=l.items.filter(O);e.length===0?h.innerHTML=`<div class="empty-state text-center p-md text-muted text-sm italic">No videos available</div>`:e.forEach((e,t)=>{let n=f.content.cloneNode(!0).querySelector(`.merge-item`);n.querySelector(`.remove-item-btn`).remove();let r=n.querySelector(`.item-title`),i=e.path||e.title;r.textContent=i&&i.includes(`/`)?i:e.title,r.title=i||e.title,n.querySelector(`.item-dur`).textContent=e.duration||`--:--`,T.includes(e)&&(n.classList.add(`bg-primary`,`text-white`),n.classList.remove(`hover:bg-tertiary`));let a=()=>{T.push(e),k(),j(),D()};n.draggable=!1,n.setAttribute(`role`,`button`),n.setAttribute(`aria-label`,`Add ${e.title}`),n.tabIndex=0,n.addEventListener(`click`,a),n.addEventListener(`keydown`,e=>{(e.key===`Enter`||e.key===` `)&&(e.preventDefault(),a(),h.children[t]?.focus())}),h.appendChild(n)})},A=(e,t)=>{T.splice(t,0,...T.splice(e,1)),j()},j=()=>{g.innerHTML=``,T.length===0?g.appendChild(y):T.forEach((t,n)=>{if(!t){e.warn(`Undefined item in selectedVideos at index`,n);return}let r=f.content.cloneNode(!0).querySelector(`.merge-item`),i=r.querySelector(`.item-title`);i.textContent=t.title,i.title=t.title,r.querySelector(`.item-dur`).textContent=t.duration||`--:--`,r.prepend(o({list:g,index:n,count:T.length,name:t.title,move:A})),r.querySelector(`.remove-item-btn`).addEventListener(`click`,e=>{e.stopPropagation(),T.splice(n,1),k(),j(),D()}),r.addEventListener(`dragstart`,e=>{e.dataTransfer.effectAllowed=`move`,e.dataTransfer.setData(`text/plain`,n),r.classList.add(`opacity-50`)}),r.addEventListener(`dragend`,()=>{r.classList.remove(`opacity-50`),g.querySelectorAll(`.merge-item`).forEach(e=>e.classList.remove(`border-primary`))}),r.addEventListener(`dragover`,e=>{e.preventDefault(),e.dataTransfer.dropEffect=`move`,r.classList.add(`border-primary`)}),r.addEventListener(`dragleave`,()=>{r.classList.remove(`border-primary`)}),r.addEventListener(`drop`,e=>{e.preventDefault();let t=parseInt(e.dataTransfer.getData(`text/plain`)),r=n;t!==r&&A(t,r)}),g.appendChild(r)})};p.open(),k(),j(),D(),_.addEventListener(`click`,async()=>{if(T.length<2)return;let e=Math.round(parseFloat(b.value)/2)*2,t=Math.round(parseFloat(x.value)/2)*2,r=C.value,o=w.value;!e||!t||e<128||t<128?s.show(`Enter a resolution of at least 128×128.`,4e3,!0):e>7680||t>7680?s.show(`Enter a resolution of at most 7680×7680.`,4e3,!0):(_.disabled=!0,_.innerHTML=`<span class="spinner-sm border-2 border-current border-t-transparent rounded-full w-4 h-4 animate-spin mr-xs"></span> Merging...`,(await a({name:`Merge`,subject:`${T.length} videos`,background:!0,modal:p,work:async({signal:a,onProgress:s})=>{let c=[];for(let e of T)c.push(await i.getSourceBlob(e,()=>l.save()));return n.merge({inputs:c,format:`mp4`,resolution:{width:e,height:t},scaleMode:r,backgroundColor:o,onProgress:s,signal:a})},done:async e=>{let t=T[T.length-1],n=`merged-${new Date().toISOString().replace(/[:.]/g,`-`)}.mp4`,r=t?.path||t?.title||``,i=r.includes(`/`)?r.substring(0,r.lastIndexOf(`/`)):``,{item:a}=l.insertProcessedItem(t,e,n,{type:`video/mp4`,duration:null,extra:{path:i?`${i}/${n}`:n}});await l.ensureMetadata(a)}})).ok||(_.disabled=!1,_.innerHTML=`<span class="mr-xs">Merge</span><svg width="16" height="16" fill="currentColor"><use href="assets/icons/sprite.svg#icon-copy"></use></svg>`))})}};export{l as MergeMenu};
//# sourceMappingURL=MergeMenu-BU7ogHnN.js.map