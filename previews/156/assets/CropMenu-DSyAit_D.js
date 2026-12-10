import{t as e}from"./MediaProcessor-Cj3VjrYp.js";import{a as t,c as n,o as r,u as i}from"./Playlist-DtrBnzda.js";import{a,c as o,i as s,o as c,r as l,s as u}from"./BoxEditorUtils-sS8LSvKh.js";import{t as d}from"./MenuJob-DQ6m8EAD.js";import{r as f}from"./PreviewPlayer-lziSFmtt.js";t(`<!-- crop: loaded with its tool (ui/menus/core/Templates.js) -->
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
`);var p=64,m=class{static async init(e,t){let{modal:i,content:a}=r(`Crop`,`crop-content-template`,n.crop);if(!i)return;let o=a.querySelector(`.crop-preview-wrapper`),c={playerContainer:null,cropWrapper:o,cropOverlay:o.querySelector(`[data-crop-overlay]`),cropBox:o.querySelector(`[data-crop-box]`),inputs:{left:a.querySelector(`#crop-left`),top:a.querySelector(`#crop-top`),width:a.querySelector(`#crop-width`),height:a.querySelector(`#crop-height`)},buttons:{crop:a.querySelector(`.crop-btn`),download:a.querySelector(`.download-btn`)},progress:{section:a.querySelector(`.progress-section`),text:a.querySelector(`.progress-percentage`),status:a.querySelector(`.progress-status`)},messages:{error:a.querySelector(`.error-message`),success:a.querySelector(`.success-message`)}},l={video:{width:0,height:0},box:{x:0,y:0,width:0,height:0},preview:{scale:1,offsetX:0,offsetY:0,displayWidth:0,displayHeight:0}},d=await f(i,t);if(!d)return;d.adopt(c.cropOverlay),c.playerContainer=d.wrapper,l.video={...d.video};let m=h(c,l),y=s(c.cropOverlay,c.cropBox,l,p,()=>{u(c.cropBox,l),g(c,l)});_(c,l),v(c,l,e,t,i),i.onCleanup(()=>{y.dispose(),clearTimeout(m.timer),m.current?.disconnect()})}};function h(e,t){let n={timer:null,current:null};return t.box={x:0,y:0,width:t.video.width,height:t.video.height},n.timer=setTimeout(()=>{o(e.cropOverlay,t),u(e.cropBox,t),g(e,t),e.playerContainer&&(n.current=l(e.playerContainer,e.cropOverlay,t,()=>u(e.cropBox,t)))},200),n}function g(e,t){e.inputs.left.value=Math.round(t.box.x),e.inputs.top.value=Math.round(t.box.y),e.inputs.width.value=Math.round(t.box.width),e.inputs.height.value=Math.round(t.box.height)}function _(e,t){let n=()=>{t.box.x=Math.max(0,parseInt(e.inputs.left.value)||0),t.box.y=Math.max(0,parseInt(e.inputs.top.value)||0),t.box.width=Math.max(p,parseInt(e.inputs.width.value)||p),t.box.height=Math.max(p,parseInt(e.inputs.height.value)||p),t.box.x=Math.min(t.box.x,Math.max(0,t.video.width-p)),t.box.y=Math.min(t.box.y,Math.max(0,t.video.height-p)),t.box.width=Math.min(t.box.width,t.video.width-t.box.x),t.box.height=Math.min(t.box.height,t.video.height-t.box.y),o(e.cropOverlay,t),u(e.cropBox,t),g(e,t)};Object.values(e.inputs).forEach(e=>{e.addEventListener(`change`,n)})}function v(t,n,r,o,s){t.buttons.crop.addEventListener(`click`,async()=>{let l=Math.floor(n.box.width/2)*2,u=Math.floor(n.box.height/2)*2;l<p||u<p?a(t.messages.error,`Crop must be at least ${p}px`):l>=n.video.width-1&&u>=n.video.height-1?a(t.messages.error,`The box is the whole picture. Make it smaller first.`):(t.messages.error.classList.add(`hidden`),c(t.progress,`Cropping to ${l}x${u}...`),await d({name:`Crop`,subject:r.title,background:!0,modal:s,work:async({signal:t,onProgress:a})=>{let s=await i.getSourceBlob(r,()=>o.save());return e.process({source:s,format:`mp4`,quality:100,crop:{left:Math.round(n.box.x),top:Math.round(n.box.y),width:l,height:u},onProgress:a,signal:t})},done:e=>{let n=r.title.replace(/\.[^/.]+$/,``)+`-crop-${l}x${u}.mp4`,{url:i}=o.insertProcessedItem(r,e,n);t.buttons.download.href=i,t.buttons.download.download=n,t.buttons.download.classList.remove(`hidden`),t.messages.success.textContent=`✓ Added to playlist`}}))})}export{m as CropMenu};
//# sourceMappingURL=CropMenu-DSyAit_D.js.map