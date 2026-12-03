import{t as e}from"./MediaProcessor-UOfscTEU.js";import{a as t,l as n,s as r}from"./Playlist-Bpd7ke1n.js";import{a as i,c as a,i as o,o as s,r as c,s as l}from"./BoxEditorUtils-B_XI4FH-.js";import{t as u}from"./MenuJob-F1i9rZdh.js";import{r as d}from"./PreviewPlayer-C4lUVsTQ.js";import{t as f}from"./Templates-DuKuTQ0b.js";f(`<!-- crop: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Crop Content Template -->
<template id="crop-content-template">
    <!-- Left Panel: Video Preview with Crop Box -->
    <div class="modal-video-panel">
        <!-- The overlay moves over the main player's picture when Crop opens -->
        <div class="crop-preview-wrapper" style="position: relative;">
            <!-- Crop Overlay (sibling to player, positioned over it via CSS) -->
            <div class="crop-overlay" data-crop-overlay>
                <div class="crop-box" data-crop-box>
                    <div class="crop-handle crop-handle-nw" data-handle="nw"></div>
                    <div class="crop-handle crop-handle-n" data-handle="n"></div>
                    <div class="crop-handle crop-handle-ne" data-handle="ne"></div>
                    <div class="crop-handle crop-handle-e" data-handle="e"></div>
                    <div class="crop-handle crop-handle-se" data-handle="se"></div>
                    <div class="crop-handle crop-handle-s" data-handle="s"></div>
                    <div class="crop-handle crop-handle-sw" data-handle="sw"></div>
                    <div class="crop-handle crop-handle-w" data-handle="w"></div>
                </div>
            </div>
        </div>
    </div>

    <!-- Right Panel: Crop Coordinates -->
    <div class="modal-controls-panel">
        <div class="tool-card">
            <div class="tool-card-header">
                <span class="tool-card-title">Crop Position</span>
            </div>
            <div class="crop-coords-grid tool-card-grid">
                <div class="tool-card-input">
                    <label for="crop-left">LEFT (px)</label>
                    <input type="number" id="crop-left" class="mb-input font-mono text-center" min="0" step="1"
                        value="0">
                </div>
                <div class="tool-card-input">
                    <label for="crop-top">TOP (px)</label>
                    <input type="number" id="crop-top" class="mb-input font-mono text-center" min="0" step="1"
                        value="0">
                </div>
            </div>
        </div>

        <div class="tool-card">
            <div class="tool-card-header">
                <span class="tool-card-title">Crop Size</span>
            </div>
            <div class="crop-coords-grid tool-card-grid">
                <div class="tool-card-input">
                    <label for="crop-width">WIDTH (px)</label>
                    <input type="number" id="crop-width" class="mb-input font-mono text-center" min="64" step="2"
                        value="0">
                </div>
                <div class="tool-card-input">
                    <label for="crop-height">HEIGHT (px)</label>
                    <input type="number" id="crop-height" class="mb-input font-mono text-center" min="64" step="2"
                        value="0">
                </div>
            </div>
            <div class="tool-card-info">Drag the corners to adjust the crop area</div>
        </div>
    </div>
</template>
`);var p=64,m=class{static async init(e,n){let{modal:i,content:a}=t(`Crop`,`crop-content-template`,r.crop);if(!i)return;let s=a.querySelector(`.crop-preview-wrapper`),c={playerContainer:null,cropWrapper:s,cropOverlay:s.querySelector(`[data-crop-overlay]`),cropBox:s.querySelector(`[data-crop-box]`),inputs:{left:a.querySelector(`#crop-left`),top:a.querySelector(`#crop-top`),width:a.querySelector(`#crop-width`),height:a.querySelector(`#crop-height`)},buttons:{crop:a.querySelector(`.crop-btn`),download:a.querySelector(`.download-btn`)},progress:{section:a.querySelector(`.progress-section`),text:a.querySelector(`.progress-percentage`),status:a.querySelector(`.progress-status`)},messages:{error:a.querySelector(`.error-message`),success:a.querySelector(`.success-message`)}},u={video:{width:0,height:0},box:{x:0,y:0,width:0,height:0},preview:{scale:1,offsetX:0,offsetY:0,displayWidth:0,displayHeight:0}},f=await d(i,n);if(!f)return;f.adopt(c.cropOverlay),c.playerContainer=f.wrapper,u.video={...f.video};let m=h(c,u),y=o(c.cropOverlay,c.cropBox,u,p,()=>{l(c.cropBox,u),g(c,u)});_(c,u),v(c,u,e,n,i),i.onCleanup(()=>{y.dispose(),clearTimeout(m.timer),m.current?.disconnect()})}};function h(e,t){let n={timer:null,current:null};return t.box={x:0,y:0,width:t.video.width,height:t.video.height},n.timer=setTimeout(()=>{a(e.cropOverlay,t),l(e.cropBox,t),g(e,t),e.playerContainer&&(n.current=c(e.playerContainer,e.cropOverlay,t,()=>l(e.cropBox,t)))},200),n}function g(e,t){e.inputs.left.value=Math.round(t.box.x),e.inputs.top.value=Math.round(t.box.y),e.inputs.width.value=Math.round(t.box.width),e.inputs.height.value=Math.round(t.box.height)}function _(e,t){let n=()=>{t.box.x=Math.max(0,parseInt(e.inputs.left.value)||0),t.box.y=Math.max(0,parseInt(e.inputs.top.value)||0),t.box.width=Math.max(p,parseInt(e.inputs.width.value)||p),t.box.height=Math.max(p,parseInt(e.inputs.height.value)||p),t.box.x=Math.min(t.box.x,Math.max(0,t.video.width-p)),t.box.y=Math.min(t.box.y,Math.max(0,t.video.height-p)),t.box.width=Math.min(t.box.width,t.video.width-t.box.x),t.box.height=Math.min(t.box.height,t.video.height-t.box.y),a(e.cropOverlay,t),l(e.cropBox,t),g(e,t)};Object.values(e.inputs).forEach(e=>{e.addEventListener(`change`,n)})}function v(t,r,a,o,c){t.buttons.crop.addEventListener(`click`,async()=>{let l=Math.floor(r.box.width/2)*2,d=Math.floor(r.box.height/2)*2;l<p||d<p?i(t.messages.error,`Crop must be at least ${p}px`):l>=r.video.width-1&&d>=r.video.height-1?i(t.messages.error,`The box is the whole picture. Make it smaller first.`):(t.messages.error.classList.add(`hidden`),s(t.progress,`Cropping to ${l}x${d}...`),await u({name:`Crop`,subject:a.title,background:!0,modal:c,work:async({signal:t,onProgress:i})=>{let s=await n.getSourceBlob(a,()=>o.save());return e.process({source:s,format:`mp4`,quality:100,crop:{left:Math.round(r.box.x),top:Math.round(r.box.y),width:l,height:d},onProgress:i,signal:t})},done:e=>{let n=a.title.replace(/\.[^/.]+$/,``)+`-crop-${l}x${d}.mp4`,{url:r}=o.insertProcessedItem(a,e,n);t.buttons.download.href=r,t.buttons.download.download=n,t.buttons.download.classList.remove(`hidden`),t.messages.success.textContent=`✓ Added to playlist`}}))})}export{m as CropMenu};
//# sourceMappingURL=CropMenu-k7_Urg_j.js.map