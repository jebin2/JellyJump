import{t as e}from"./Logger-37kdk1PB.js";import{t}from"./MediaProcessor-E0FaXIOh.js";import{a as n,l as r,s as i}from"./Playlist-CfWwqKiM.js";import{dt as a,ft as o,mt as s}from"./PlayerUIUpdates-D_gGzjlx.js";import{n as c,s as l,t as u}from"./BoxEditorUtils-B_XI4FH-.js";import{r as d}from"./PreviewPlayer-C4lUVsTQ.js";import{t as f}from"./MenuJob-dLClZe3-.js";import{t as p}from"./Templates-DuKuTQ0b.js";p(`<!-- watermark: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Watermark Content Template -->
<template id="watermark-content-template">
    <!-- Right Panel: Watermark Controls -->
    <div class="modal-controls-panel">
        <label class="toggle-switch" style="flex-shrink: 0; padding: 4px 0;">
            <span class="toggle-label label-left">LIVE PREVIEW</span>
            <input type="checkbox" id="wm-live-preview-toggle" checked>
            <span class="toggle-slider"></span>
        </label>

        <label class="text-xs text-secondary font-mono mb-xs block" style="flex-shrink: 0;">WATERMARK AREAS</label>
        <div id="watermark-areas-list" class="tool-cards-list">
            <div class="empty-state text-center py-xl text-muted text-xs italic">No watermarks added. Draw on the video
                to add a watermark.</div>
        </div>
    </div>
</template>

<!-- Watermark Item Template -->
<template id="watermark-item-template">
    <div class="watermark-item tool-card" style="cursor: pointer;">
        <!-- Header: Title + Remove -->
        <div class="tool-card-header">
            <span class="wm-item-title tool-card-title">Watermark</span>
            <button class="remove-wm-btn tool-card-remove">✕</button>
        </div>

        <!-- Time: Start / End -->
        <div class="tool-card-times">
            <div class="tool-card-input">
                <label>Start</label>
                <input type="text" class="mb-input font-mono wm-start-time" placeholder="0:00.000">
                <button class="set-current-start jellyjump-btn-small" title="Set the start to the current time">Start here</button>
            </div>
            <div class="tool-card-input">
                <label>End</label>
                <input type="text" class="mb-input font-mono wm-end-time" placeholder="0:00.000">
                <button class="set-current-end jellyjump-btn-small" title="Set the end to the current time">End here</button>
            </div>
        </div>

        <!-- Type Toggle -->
        <div style="margin-bottom: 8px;">
            <label class="toggle-switch" style="padding: 2px 0;">
                <span class="toggle-label label-left active-text" style="font-size: 11px;">TEXT</span>
                <input type="checkbox" class="wm-item-type-toggle">
                <span class="toggle-slider"></span>
                <span class="toggle-label label-right" style="font-size: 11px;">IMAGE</span>
            </label>
        </div>

        <!-- Text Controls -->
        <div class="wm-item-text-group" style="margin-bottom: 8px;">
            <div class="tool-card-input">
                <input type="text" class="mb-input wm-item-text" placeholder="Watermark text" value="Watermark">
                <input type="color" class="wm-item-color" value="#ffffff">
            </div>
        </div>

        <!-- Image Controls (hidden by default) -->
        <div class="wm-item-image-group hidden" style="margin-bottom: 8px;">
            <input type="file" class="mb-input wm-item-image mb-input-file-choose"
                style="width: 100%; font-size: 0.85em;" accept="image/png,image/jpeg,image/webp">
        </div>

        <!-- Opacity -->
        <div style="margin-bottom: 8px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                <span class="text-xs text-secondary font-mono">Opacity</span>
                <span class="wm-item-opacity-value text-xs font-bold">100%</span>
            </div>
            <input type="range" aria-label="Opacity" class="quality-slider wm-item-opacity" style="width: 100%;" min="10" max="100"
                value="100">
        </div>

        <!-- Position & Size: 2x2 grid -->
        <div class="tool-card-grid">
            <div class="tool-card-input">
                <label>X</label>
                <input type="number" class="mb-input font-mono text-center wm-x" min="0" step="1" value="0">
            </div>
            <div class="tool-card-input">
                <label>Y</label>
                <input type="number" class="mb-input font-mono text-center wm-y" min="0" step="1" value="0">
            </div>
            <div class="tool-card-input">
                <label>W</label>
                <input type="number" class="mb-input font-mono text-center wm-width" min="1" step="1" value="0">
            </div>
            <div class="tool-card-input">
                <label>H</label>
                <input type="number" class="mb-input font-mono text-center wm-height" min="1" step="1" value="0">
            </div>
        </div>
    </div>
</template>
`);var m=class{static async init(p,m){let v=document.getElementById(`watermark-item-template`),{modal:y,content:b}=n(`Watermark`,`watermark-content-template`,i.watermark);if(!y)return;if(!v){e.error(`Watermark modal templates not found!`),y.close();return}let x=await d(y,m);if(!x)return;let S=x.wrapper,{overlay:C,box:w}=u({overlayClass:`watermark-overlay`,boxDataAttr:`data-watermark-box`});x.adopt(C);let T={containerId:null,playerContainer:x.wrapper,wrapper:x.wrapper,overlay:C,box:w};T.box.setAttribute(`data-crop-box`,``),T.box.style.border=`2px dashed rgba(255, 255, 255, 0.8)`,T.box.style.backgroundColor=`rgba(255, 255, 255, 0.08)`,T.box.style.boxShadow=`none`,T.box.style.display=`none`;let E={wmList:b.querySelector(`#watermark-areas-list`),livePreviewToggle:b.querySelector(`#wm-live-preview-toggle`),processBtn:b.querySelector(`.wm-process-btn`),downloadBtn:b.querySelector(`.download-btn`),progress:{section:b.querySelector(`.progress-section`),bar:b.querySelector(`.progress-bar-fill`),text:b.querySelector(`.progress-percentage`),status:b.querySelector(`.progress-status`)},messages:{error:b.querySelector(`.error-message`),success:b.querySelector(`.success-message`)}},D={video:{width:0,height:0},box:{x:0,y:0,width:0,height:0},preview:{scale:1},watermarkAreas:[],selectedIndex:-1},O=x.player;D.video={...x.video},x.addRenderCallback((t,n)=>{if(!O||!E.livePreviewToggle.checked||D.watermarkAreas.length===0)return;let r=O.currentTime,i=t.width,a=t.height;if(!D.video.width||!D.video.height)return;let o=i/D.video.width,s=a/D.video.height;D.watermarkAreas.forEach(t=>{if(r<t.startTime||r>t.endTime)return;let i=t.x*o,a=t.y*s,c=t.width*o,l=t.height*s;try{if(n.save(),n.globalAlpha=t.opacity||1,t.type===`image`&&t._previewImage&&t._previewImage.complete)n.drawImage(t._previewImage,i,a,c,l);else if(t.type===`text`&&t.text){let e=h(t.text,c,l);n.font=`bold ${e}px sans-serif`,n.textAlign=`center`,n.textBaseline=`middle`;let r=_(t.color);n.fillStyle=`rgb(${r.r}, ${r.g}, ${r.b})`,n.strokeStyle=`rgba(0, 0, 0, 0.5)`,n.lineWidth=e*.05;let o=i+c/2,s=a+l/2;n.strokeText(t.text,o,s),n.fillText(t.text,o,s)}n.restore()}catch(t){e.warn(`Render Watermark Failed`,t)}})});let{updateSelection:k,renderOverlayRects:A,dispose:j}=c({editorUI:T,state:D,player:O,videoPanel:S,areas:()=>D.watermarkAreas,rectClass:`wm-area-rect`,boxSelector:`[data-watermark-box]`,minSize:40,createArea:e=>({id:o(),...e,startTime:0,endTime:O.duration||10,type:`text`,text:`Watermark`,color:`#ffffff`,imageFile:null,imageDataUrl:null,opacity:1,_previewImage:null}),onSelectionChange:()=>N(),onAreaMoved:e=>M(e),zIndex:5});E.livePreviewToggle.checked=!0,E.livePreviewToggle.onchange=()=>{O&&O.seek(O.currentTime)};let M=e=>{let t=E.wmList.querySelectorAll(`.watermark-item`)[e];if(!t)return;let n=D.watermarkAreas[e];if(!n)return;let r=t.querySelector(`.wm-x`),i=t.querySelector(`.wm-y`),a=t.querySelector(`.wm-width`),o=t.querySelector(`.wm-height`);r&&(r.value=Math.round(n.x)),i&&(i.value=Math.round(n.y)),a&&(a.value=Math.round(n.width)),o&&(o.value=Math.round(n.height))},N=()=>{let e=E.wmList;e.innerHTML=``,D.watermarkAreas.length===0?e.innerHTML=`<div class="empty-state text-center py-xl text-muted text-xs italic">No watermarks added. Draw on the video to add a watermark.</div>`:D.watermarkAreas.forEach((t,n)=>{let r=v.content.cloneNode(!0);if(n===D.selectedIndex){let e=r.querySelector(`.watermark-item`)||r.firstElementChild;e&&e.classList.add(`active`,`border-primary`,`bg-primary/10`)}r.querySelector(`.wm-item-title`).textContent=`Watermark #${n+1}`;let i=r.querySelector(`.wm-start-time`),o=r.querySelector(`.wm-end-time`);i.value=a(t.startTime),o.value=a(t.endTime);let c=r.querySelector(`.wm-item-type-toggle`),u=r.querySelector(`.wm-item-text-group`),d=r.querySelector(`.wm-item-image-group`);c.checked=t.type===`image`,t.type===`image`&&(u.classList.add(`hidden`),d.classList.remove(`hidden`));let f=r.querySelector(`.wm-item-text`),p=r.querySelector(`.wm-item-color`);f.value=t.text||`Watermark`,p.value=t.color||`#ffffff`;let m=r.querySelector(`.wm-item-opacity`),h=r.querySelector(`.wm-item-opacity-value`);m.value=Math.round((t.opacity||1)*100),h.textContent=`${m.value}%`;let g=r.querySelector(`.wm-x`),_=r.querySelector(`.wm-y`),y=r.querySelector(`.wm-width`),b=r.querySelector(`.wm-height`);g.value=Math.round(t.x),_.value=Math.round(t.y),y.value=Math.round(t.width),b.value=Math.round(t.height);let x=r.querySelector(`.watermark-item`)||r.firstElementChild;x.onclick=e=>{e.target.tagName===`INPUT`||e.target.tagName===`BUTTON`||e.target.closest(`button`)||e.target.closest(`.toggle-switch`)||e.target.tagName===`LABEL`||k(n)},r.querySelector(`.remove-wm-btn`).onclick=e=>{e.stopPropagation(),D.watermarkAreas.splice(n,1),D.selectedIndex===n?k(-1):D.selectedIndex>n?k(D.selectedIndex-1):N()},c.onchange=()=>{t.type=c.checked?`image`:`text`,t.type===`text`?(u.classList.remove(`hidden`),d.classList.add(`hidden`)):(u.classList.add(`hidden`),d.classList.remove(`hidden`)),O&&O.seek(O.currentTime)},f.oninput=()=>{t.text=f.value,O&&O.seek(O.currentTime)},p.oninput=()=>{t.color=p.value,O&&O.seek(O.currentTime)};let S=r.querySelector(`.wm-item-image`);S.onchange=e=>{let r=e.target.files[0];if(!r)return;t.imageFile=r;let i=new FileReader;i.onload=e=>{t.imageDataUrl=e.target.result;let r=new Image;r.onload=()=>{t._previewImage=r;let e=r.width/r.height;t.height=t.width/e,n===D.selectedIndex&&(D.box.height=t.height,l(T.box,D),M(n)),O&&O.seek(O.currentTime),O&&O.seek(O.currentTime)},r.src=e.target.result},i.readAsDataURL(r)},m.oninput=()=>{let e=parseInt(m.value);t.opacity=e/100,h.textContent=`${e}%`,O&&O.seek(O.currentTime)},r.querySelector(`.set-current-start`).onclick=e=>{e.stopPropagation(),t.startTime=O.currentTime,i.value=a(t.startTime)},r.querySelector(`.set-current-end`).onclick=e=>{e.stopPropagation(),t.endTime=O.currentTime,o.value=a(t.endTime)},i.onchange=()=>{let e=s(i.value);e!==null&&(t.startTime=Math.min(e,O.duration)),i.value=a(t.startTime)},o.onchange=()=>{let e=s(o.value);e!==null&&(t.endTime=Math.min(e,O.duration)),o.value=a(t.endTime)};let C=()=>{n===D.selectedIndex&&(D.box.x=t.x,D.box.y=t.y,D.box.width=t.width,D.box.height=t.height,l(T.box,D)),A(),O&&O.seek(O.currentTime)};g.onchange=()=>{let e=parseInt(g.value,10);isNaN(e)||(t.x=Math.max(0,Math.min(e,(D.video.width||1920)-t.width)),C())},_.onchange=()=>{let e=parseInt(_.value,10);isNaN(e)||(t.y=Math.max(0,Math.min(e,(D.video.height||1080)-t.height)),C())},y.onchange=()=>{let e=parseInt(y.value,10);!isNaN(e)&&e>=40&&(t.width=Math.min(e,(D.video.width||1920)-t.x),C())},b.onchange=()=>{let e=parseInt(b.value,10);!isNaN(e)&&e>=40&&(t.height=Math.min(e,(D.video.height||1080)-t.y),C())},e.appendChild(r)})};E.processBtn.onclick=async()=>{if(D.watermarkAreas.length===0){E.messages.error.textContent=`Draw a box on the video first.`,E.messages.error.classList.remove(`hidden`);return}let e=D.watermarkAreas.findIndex(e=>e.type===`image`?!e.imageFile:!e.text.trim()),n=D.watermarkAreas.findIndex(e=>e.endTime<=e.startTime);if(e>=0||n>=0){E.messages.error.textContent=e>=0?`Watermark #${e+1} has no ${D.watermarkAreas[e].type===`image`?`image`:`text`} yet.`:`Watermark #${n+1} ends before it starts.`,E.messages.error.classList.remove(`hidden`);return}E.messages.error.classList.add(`hidden`),k(-1);let i=p.title.split(`.`).pop().toLowerCase(),a=[`mp4`,`webm`,`mov`].includes(i)?i:`mp4`;await f({name:`Watermark`,subject:p.title,background:!0,failureText:e=>e.message,modal:y,work:async({signal:e,onProgress:n})=>t.process({source:await r.getSourceBlob(p,()=>m.save()),format:a,quality:100,watermark:{items:D.watermarkAreas.map(g)},onProgress:e=>n(e,e<.9?`Watermarking...`:`Finalizing...`),signal:e}),done:e=>{let t=p.title.replace(/\.[^/.]+$/,``)+`-watermarked.${a}`,{url:n}=m.insertProcessedItem(p,e,t,{type:`video/${a}`});E.downloadBtn.href=n,E.downloadBtn.download=t,E.downloadBtn.classList.remove(`hidden`)}})},y.onCleanup(j)}};function h(e,t,n){return Math.max(8,Math.min(t/(Math.max(1,e.length)*.6),n*.8))}function g(e){let t={id:e.id,type:e.type,x:Math.round(e.x),y:Math.round(e.y),width:Math.round(e.width),height:Math.round(e.height),opacity:e.opacity,startTime:e.startTime,endTime:e.endTime};if(e.type===`text`){let n=h(e.text,e.width,e.height),r=document.createElement(`canvas`).getContext(`2d`);r.font=`bold ${n}px sans-serif`;let i=r.measureText(e.text).width;t.text=e.text,t.x=Math.round(e.x+(e.width-i)/2),t.y=Math.round(e.y+(e.height-n)/2),t.fontSize=Math.round(n),t.font=`bold ${Math.round(n)}px sans-serif`,t.fillStyle=(()=>{let t=_(e.color);return`rgb(${t.r}, ${t.g}, ${t.b})`})(),t.strokeStyle=`rgba(0, 0, 0, 0.5)`,t.lineWidth=Math.round(n)*.05,t.textAlign=`left`,t.textBaseline=`top`}else e.type===`image`&&(t.image=e.imageFile);return t}function _(e){let t=/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(e);return t?{r:parseInt(t[1],16),g:parseInt(t[2],16),b:parseInt(t[3],16)}:{r:255,g:255,b:255}}export{m as WatermarkMenu};
//# sourceMappingURL=WatermarkMenu-BAKRpIHr.js.map