import{t as e}from"./MediaProcessor-B6liAzX2.js";import{ct as t}from"./PlayerUIUpdates-BL7P7ZyX.js";import{a as n,c as r,i,o as a,r as o,s}from"./BoxEditorUtils-sS8LSvKh.js";import{a as c,c as l,o as u}from"./Playlist-BWKNQB7F.js";import{t as d}from"./MenuJob-DJEw3Fat.js";import{r as f}from"./PreviewPlayer-lziSFmtt.js";c(`<!-- crop: loaded with its tool (ui/menus/core/Templates.js) -->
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
`);var p=64,m=class{static async init(e,t){let{modal:n,content:r}=u(`Crop`,`crop-content-template`,l.crop);if(!n)return;let a=r.querySelector(`.crop-preview-wrapper`),o={playerContainer:null,cropWrapper:a,cropOverlay:a.querySelector(`[data-crop-overlay]`),cropBox:a.querySelector(`[data-crop-box]`),inputs:{left:r.querySelector(`#crop-left`),top:r.querySelector(`#crop-top`),width:r.querySelector(`#crop-width`),height:r.querySelector(`#crop-height`)},buttons:{crop:r.querySelector(`.crop-btn`),download:r.querySelector(`.download-btn`)},progress:{section:r.querySelector(`.progress-section`),text:r.querySelector(`.progress-percentage`),status:r.querySelector(`.progress-status`)},messages:{error:r.querySelector(`.error-message`),success:r.querySelector(`.success-message`)}},c={video:{width:0,height:0},box:{x:0,y:0,width:0,height:0},preview:{scale:1,offsetX:0,offsetY:0,displayWidth:0,displayHeight:0}},d=await f(n,t);if(!d)return;d.adopt(o.cropOverlay),o.playerContainer=d.wrapper,c.video={...d.video};let m=h(o,c),y=i(o.cropOverlay,o.cropBox,c,p,()=>{s(o.cropBox,c),g(o,c)});_(o,c),v(o,c,e,t,n),n.onCleanup(()=>{y.dispose(),clearTimeout(m.timer),m.current?.disconnect()})}};function h(e,t){let n={timer:null,current:null};return t.box={x:0,y:0,width:t.video.width,height:t.video.height},n.timer=setTimeout(()=>{r(e.cropOverlay,t),s(e.cropBox,t),g(e,t),e.playerContainer&&(n.current=o(e.playerContainer,e.cropOverlay,t,()=>s(e.cropBox,t)))},200),n}function g(e,t){e.inputs.left.value=Math.round(t.box.x),e.inputs.top.value=Math.round(t.box.y),e.inputs.width.value=Math.round(t.box.width),e.inputs.height.value=Math.round(t.box.height)}function _(e,t){let n=()=>{t.box.x=Math.max(0,parseInt(e.inputs.left.value)||0),t.box.y=Math.max(0,parseInt(e.inputs.top.value)||0),t.box.width=Math.max(p,parseInt(e.inputs.width.value)||p),t.box.height=Math.max(p,parseInt(e.inputs.height.value)||p),t.box.x=Math.min(t.box.x,Math.max(0,t.video.width-p)),t.box.y=Math.min(t.box.y,Math.max(0,t.video.height-p)),t.box.width=Math.min(t.box.width,t.video.width-t.box.x),t.box.height=Math.min(t.box.height,t.video.height-t.box.y),r(e.cropOverlay,t),s(e.cropBox,t),g(e,t)};Object.values(e.inputs).forEach(e=>{e.addEventListener(`change`,n)})}function v(r,i,o,s,c){r.buttons.crop.addEventListener(`click`,async()=>{let l=Math.floor(i.box.width/2)*2,u=Math.floor(i.box.height/2)*2;l<p||u<p?n(r.messages.error,`Crop must be at least ${p}px`):l>=i.video.width-1&&u>=i.video.height-1?n(r.messages.error,`The box is the whole picture. Make it smaller first.`):(r.messages.error.classList.add(`hidden`),a(r.progress,`Cropping to ${l}x${u}...`),await d({name:`Crop`,subject:o.title,background:!0,modal:c,work:async({signal:n,onProgress:r})=>{let a=await t.getSourceBlob(o,()=>s.save());return e.process({source:a,format:`mp4`,quality:100,crop:{left:Math.round(i.box.x),top:Math.round(i.box.y),width:l,height:u},onProgress:r,signal:n})},done:e=>{let t=o.title.replace(/\.[^/.]+$/,``)+`-crop-${l}x${u}.mp4`,{url:n}=s.insertProcessedItem(o,e,t);r.buttons.download.href=n,r.buttons.download.download=t,r.buttons.download.classList.remove(`hidden`),r.messages.success.textContent=`✓ Added to playlist`}}))})}export{m as CropMenu};
//# sourceMappingURL=CropMenu-CHSCIuom.js.map