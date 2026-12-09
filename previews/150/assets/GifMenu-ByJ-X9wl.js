import{m as e}from"./ErrorReporter-BMKuJxq8.js";import{t}from"./MediaProcessor-D6wNcsLK.js";import{a as n,c as r,o as i,u as a}from"./Playlist-BvRhynCo.js";import{ot as o,st as s,ut as c}from"./PlayerUIUpdates-BAlS_kUY.js";import{t as l}from"./CustomDropdown-CVU7lC-h.js";import{t as u}from"./MenuJob-xnvwqMcQ.js";import{a as d,t as f}from"./PreviewPlayer-lziSFmtt.js";n(`<!-- gif: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- GIF Creation Content Template -->
<template id="gif-content-template">
    <!-- Loading State -->
    <div class="gif-loading flex flex-col items-center justify-center p-xl text-muted" style="grid-column: 1 / -1;">
        <div class="spinner-md border-4 border-current border-t-transparent rounded-full w-8 h-8 animate-spin mb-sm">
        </div>
        <span>Loading video info...</span>
    </div>

    <div class="gif-content hidden" style="display: contents;">
        <!-- Right Panel: Controls -->
        <div class="modal-controls-panel">
            <div class="tool-card mb-md">
                <div class="tool-card-times">
                    <div class="tool-card-input">
                        <label>Start</label>
                        <input type="text" id="gif-start-input" class="mb-input font-mono" placeholder="0:00.000">
                        <button id="gif-set-start-btn" class="jellyjump-btn-small" title="Set the start to the current time">Start here</button>
                    </div>
                    <div class="tool-card-input">
                        <label>End</label>
                        <input type="text" id="gif-end-input" class="mb-input font-mono" placeholder="0:00.000">
                        <button id="gif-set-end-btn" class="jellyjump-btn-small" title="Set the end to the current time">End here</button>
                    </div>
                </div>
                <div class="tool-card-info">Duration: <span class="gif-duration">00:00:00</span></div>
            </div>

            <!-- Validation Error -->
            <div class="time-validation-error hidden text-danger text-sm"></div>

            <!-- GIF Settings -->
            <div class="gif-settings">
                <label class="text-xs text-secondary font-mono mb-xs block">GIF SETTINGS</label>

                <!-- Frame Rate -->
                <div class="setting-group mb-sm">
                    <label class="text-xs font-bold mb-xs block">Frame Rate</label>
                    <div class="jellyjump-menu-btn-container">
                        <div class="mb-select jellyjump-menu-btn w-full" id="gif-fps-btn" aria-haspopup="true"
                            aria-expanded="false">
                            <span>15 FPS (Recommended)</span>
                        </div>
                        <div class="jellyjump-menu w-full" id="gif-fps-menu" role="menu">
                            <div class="jellyjump-menu-item" data-value="5" role="menuitem">
                                <span class="menu-label text-sm">5 FPS (Smallest)</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="10" role="menuitem">
                                <span class="menu-label text-sm">10 FPS (Smooth)</span>
                            </div>
                            <div class="jellyjump-menu-item active" data-value="15" role="menuitem">
                                <span class="menu-label text-sm font-bold">15 FPS (Recommended)</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="20" role="menuitem">
                                <span class="menu-label text-sm">20 FPS (Very smooth)</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Size -->
                <div class="setting-group mb-sm">
                    <label class="text-xs font-bold mb-xs block">Size</label>
                    <div class="jellyjump-menu-btn-container">
                        <div class="mb-select jellyjump-menu-btn w-full" id="gif-size-btn" aria-haspopup="true"
                            aria-expanded="false">
                            <span>480p</span>
                        </div>
                        <div class="jellyjump-menu w-full" id="gif-size-menu" role="menu">
                            <div class="jellyjump-menu-item" data-value="original" role="menuitem">
                                <span class="menu-label text-sm">Original Size</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="720" role="menuitem">
                                <span class="menu-label text-sm">720p</span>
                            </div>
                            <div class="jellyjump-menu-item active" data-value="480" role="menuitem">
                                <span class="menu-label text-sm font-bold">480p</span>
                            </div>
                            <div class="jellyjump-menu-item" data-value="360" role="menuitem">
                                <span class="menu-label text-sm">360p</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Quality -->
                <div class="setting-group">
                    <div class="flex-between mb-xs">
                        <span class="text-xs font-bold">Quality</span>
                        <span id="gif-quality-value" class="text-xs font-bold">High</span>
                    </div>
                    <input type="range" aria-label="Quality" class="quality-slider" id="gif-quality" min="40" max="100" step="20" value="80">
                    <div class="flex-between mt-xs text-[10px] text-secondary">
                        <span>Low</span>
                        <span>Medium</span>
                        <span>High</span>
                        <span>Original</span>
                    </div>
                </div>
            </div>
            <!-- The GIF made, shown here once its job is done -->
            <div class="gif-preview-section hidden mt-sm">
                <div class="gif-preview-container border border-border rounded p-sm bg-tertiary flex justify-center">
                    <img class="gif-preview-image" src="" alt="GIF preview"
                        style="max-width: 100%; height: auto; max-height: 200px;">
                </div>
                <div class="text-xs text-muted mt-xs">
                    GIF size: <span class="gif-file-size">-</span>
                </div>
            </div>
        </div>
    </div>
</template>
`);var p=class{static async init(n,p){let{modal:m,content:h}=i(`GIF`,`gif-content-template`,r.gif);if(!m)return;let g=h.querySelector(`.gif-loading`),_=h.querySelector(`.gif-content`),v=h.querySelector(`#gif-start-input`),y=h.querySelector(`#gif-end-input`),b=h.querySelector(`#gif-set-start-btn`),x=h.querySelector(`#gif-set-end-btn`),S=h.querySelector(`.gif-duration`),C=h.querySelector(`.time-validation-error`),w=h.querySelector(`#gif-fps-btn`),T=h.querySelector(`#gif-fps-menu`),E=l.init({button:w,menu:T,initialValue:`15`}),D=h.querySelector(`#gif-size-btn`),O=h.querySelector(`#gif-size-menu`),k=l.init({button:D,menu:O,initialValue:`480`}),A=h.querySelector(`#gif-quality`),j=h.querySelector(`#gif-quality-value`),M=h.querySelector(`.create-gif-btn`),N=h.querySelector(`.download-btn`),P=h.querySelector(`.gif-preview-section`),F=h.querySelector(`.gif-preview-image`),I=h.querySelector(`.gif-file-size`);await p.ensureMetadata(n);let L=0;n.duration&&typeof n.duration==`string`&&n.duration!==`--:--`&&(L=c(n.duration)),g.classList.add(`hidden`),_.classList.remove(`hidden`);let R=0,z=Math.min(L,10);v.value=s(R),y.value=s(z),S.textContent=s(z-R);let B=f(m,p),V=()=>{v.value=s(R),y.value=s(z);let e=Math.max(0,z-R);S.textContent=s(e),d(B,R,z),C.classList.add(`hidden`),M.disabled=!1,R>=z?(C.textContent=`Start time must be before end time`,C.classList.remove(`hidden`),M.disabled=!0):e<1?(C.textContent=`GIF duration must be at least 1 second`,C.classList.remove(`hidden`),M.disabled=!0):e>60&&(C.textContent=`GIF duration must not exceed 60 seconds`,C.classList.remove(`hidden`),M.disabled=!0)};V(),v.addEventListener(`change`,()=>{let e=c(v.value);e===null?V():(R=Math.min(Math.max(0,e),L),R>=z&&(R=Math.max(0,z-1)),V(),B&&B.seek(R))}),y.addEventListener(`change`,()=>{let e=c(y.value);e===null?V():(z=Math.min(Math.max(0,e),L),z<=R&&(z=Math.min(L,R+1)),V(),B&&B.seek(z))}),b.addEventListener(`click`,()=>{if(B){let e=B.currentTime;R=Math.min(Math.max(0,e),L),R>=z&&(z=Math.min(L,R+10)),V()}}),x.addEventListener(`click`,()=>{if(B){let e=B.currentTime;e>R&&(z=Math.min(Math.max(0,e),L),V())}}),A.addEventListener(`input`,()=>{let e=parseInt(A.value);j.textContent={40:`Low`,60:`Medium`,80:`High`,100:`Original`}[e]||`Medium`}),M.addEventListener(`click`,async()=>{let r=R,i=z,c=parseInt(E.getValue()),l=k.getValue(),d=parseInt(A.value);P.classList.add(`hidden`),N.classList.add(`hidden`),await u({name:`GIF`,subject:n.title,background:!0,modal:m,work:async({signal:o,onProgress:s})=>{let u,f;l===`original`?(u=n.videoInfo.width,f=n.videoInfo.height):(f={720:720,480:480,360:360}[l],u=Math.round(n.videoInfo.width/n.videoInfo.height*f));let m;try{m=await a.getSourceBlob(n,()=>p.save())}catch(t){throw e.error(`Failed to get source blob:`,t),Error(`Cannot access video file`)}return t.createGif({input:m,startTime:r,duration:i-r,fps:c,width:u,height:f,quality:d,onProgress:s,signal:o})},done:e=>{let t=URL.createObjectURL(e);F.src=t,I.textContent=o(e.size),P.classList.remove(`hidden`),m.body&&setTimeout(()=>{m.body.scrollTo({top:m.body.scrollHeight,behavior:`smooth`})},50);let a=Math.round(r).toString().padStart(2,`0`)+`-`+Math.round(i).toString().padStart(2,`0`),c=`${n.title.replace(/\.[^.]+$/,``)}-${a}.gif`;N.href=t,N.download=c,N.classList.remove(`hidden`),p.insertProcessedItem(n,e,c,{type:`image/gif`,mediaType:`image/gif`,duration:s(i-r),extra:{url:t,thumbnail:t}})}})}),m.onCleanup(()=>{E.destroy(),k.destroy()})}};export{p as GifMenu};
//# sourceMappingURL=GifMenu-ByJ-X9wl.js.map