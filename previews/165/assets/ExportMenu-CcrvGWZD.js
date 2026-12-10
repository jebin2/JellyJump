import{t as e}from"./MediaProcessor-BEs8Ac5B.js";import{a as t,c as n,o as r,u as i}from"./Playlist-DNhE6aFu.js";import{pt as a,ut as o}from"./PlayerUIUpdates-w6rDRRwA.js";import{f as s,n as c,o as l}from"./DecorationLayer-B35rHNNe.js";import{t as u}from"./MenuJob-BSb9MRMi.js";import{n as d}from"./html-DFFdFZxp.js";t(`<!-- export-fx: loaded with its tool (ui/menus/core/Templates.js) -->
<!-- Export with the on-screen effects baked into the file -->
<template id="export-fx-content-template">
    <div class="modal-controls-panel">
        <div class="flex flex-col gap-md p-md">
            <div class="control-group">
                <label class="text-xs text-secondary font-mono mb-sm block">BAKED INTO THE FILE</label>
                <ul class="export-fx-summary flex flex-col gap-xs text-sm"></ul>
                <p class="export-fx-empty hidden text-xs text-muted">
                    Nothing is applied yet. Open the filter panel on the player and add a
                    colour effect, a sticker, a border or a sprinkle, then come back.
                </p>
            </div>

            <div class="export-fx-subtitles hidden control-group">
                <label class="text-xs text-secondary font-mono mb-sm block">SUBTITLES</label>
                <label class="checkbox-option" title="Written as tracks viewers can turn on and off, not burned into the picture.">
                    <input type="checkbox" id="export-fx-subtitles-toggle" checked>
                    <span class="checkbox-label text-sm export-fx-subtitles-label"></span>
                </label>
            </div>

            <div class="w-full h-px bg-border my-sm"></div>

            <div class="control-group">
                <label class="text-xs text-secondary font-mono mb-sm block">RANGE</label>
                <div class="tool-card-times">
                    <div class="tool-card-input">
                        <label>Start</label>
                        <input type="text" id="export-fx-start" class="mb-input font-mono" placeholder="0:00.000">
                    </div>
                    <div class="tool-card-input">
                        <label>End</label>
                        <input type="text" id="export-fx-end" class="mb-input font-mono" placeholder="0:00.000">
                    </div>
                </div>
                <p class="text-xs text-muted mt-sm">Leave these alone to export the whole video.</p>
            </div>

            <p class="export-fx-note text-xs text-muted">
                Re-encodes the video, so it takes a while and the picture is rebuilt rather
                than copied. The audio is carried over untouched.
            </p>
        </div>
    </div>
</template>
`);var f=class t{static async init(s,c){let l=c.player,f=c.items[c.activeIndex],p=!!l&&!!f&&f.id===s.id,{modal:m,content:h}=r(`Export with effects`,`export-fx-content-template`,n.exportFx);if(!m)return;let g=h.querySelector(`.export-fx-summary`),_=h.querySelector(`.export-fx-empty`),v=h.querySelector(`#export-fx-start`),y=h.querySelector(`#export-fx-end`),b=h.querySelector(`.export-fx-btn`),x=h.querySelector(`.download-btn`),S=p?(l.subtitles?.tracks??[]).filter(e=>e.cues?.length):[],C=h.querySelector(`#export-fx-subtitles-toggle`);if(S.length){let e=S.map(e=>e.name).join(`, `);h.querySelector(`.export-fx-subtitles-label`).textContent=`Include ${S.length===1?`the subtitle track`:`${S.length} subtitle tracks`} (${e})`,h.querySelector(`.export-fx-subtitles`).classList.remove(`hidden`)}p?m.isPanel&&(_.textContent=`Nothing is applied yet. Add a colour effect, a sticker, a border or some rain with the player's Filters button.`):_.textContent=`Play this video first. The effects live on the player, so they can only be baked into the video that is on screen.`;let w=()=>{let e=p?t._describe(l):[];g.innerHTML=d`${e.map(e=>d`<li>${e}</li>`)}`;let n=!p||e.length===0&&!S.length;_.classList.toggle(`hidden`,!n),b.disabled=n};if(w(),m.isPanel&&p&&l.container){let e=0,t=()=>{cancelAnimationFrame(e),e=requestAnimationFrame(w)};for(let e of[`input`,`change`,`click`])l.container.addEventListener(e,t);m.onCleanup(()=>{cancelAnimationFrame(e);for(let e of[`input`,`change`,`click`])l.container.removeEventListener(e,t)})}await c.ensureMetadata(s);let T=0;typeof s.duration==`string`&&s.duration!==`--:--`&&(T=a(s.duration)??0),v.value=o(0),y.value=o(T);let E=h.querySelector(`.error-message`);b.addEventListener(`click`,async()=>{let t=v.value.trim()?a(v.value):0,n=y.value.trim()?a(y.value):T,r=n===null?null:Math.min(n,T||n),d=t===null||r===null?`Enter times like 1:23.4.`:r>t?``:`The end has to come after the start.`;if(E&&(E.textContent=d,E.classList.toggle(`hidden`,!d)),d)return;let f=l.videoFilters,p=f?Object.assign(Object.create(Object.getPrototypeOf(f)),f):null;await u({name:`Export FX`,subject:s.title,background:!0,modal:m,failureText:e=>e.message||`Export failed.`,work:async({signal:n,onProgress:a})=>{let o=await i.getSourceBlob(s,()=>c.save());return{blob:await e.process({source:o,format:`mp4`,quality:100,...t>0||r<T?{trim:{start:t,end:r}}:{},overlays:{filters:p,stickers:l.stickers,decorations:l.decorations,faces:l.faces},subtitles:S.length&&C?.checked?S.map(e=>({name:e.name,cues:e.cues})):null,onProgress:a,signal:n}),start:t,end:r}},done:({blob:e,start:t,end:n})=>{let r=`${s.title.replace(/\.[^/.]+$/,``)} - effects.mp4`,{url:i}=c.insertProcessedItem(s,e,r,{type:`video/mp4`,duration:o(n-t)});x.href=i,x.download=r,x.classList.remove(`hidden`)}})})}static _describe(e){let t=[],n=e.videoFilters;if(n?.isActive?.()){let e=n.effect?n.effects[n.effect]?.label:null,r=n.grade?n.grades?.[n.grade]?.label:null;r&&t.push(`Look: ${r}${n.gradeIntensity<100?` (${n.gradeIntensity}%)`:``}`);let i=n.brightness!==100||n.contrast!==100||n.saturation!==100||n.sepia>0||n.grayscale>0||n.hueRotate!==0||n.blur>0||n.invert>0;e&&t.push(`Effect: ${e}`),i&&t.push(`Colour adjustments`)}let r=e.stickers?.stickers??[];if(r.length){let e=r.filter(e=>s[e.motion]).length;t.push(`${r.length} sticker${r.length===1?``:`s`}`+(e?`, ${e} moving`:``))}let i=e.decorations;return i?.describe?t.push(...i.describe()):(i?.border&&t.push(`Border: ${c[i.border]?.label??i.border}`),i?.rain&&t.push(`${l[i.rain]?.label??i.rain} (${i.density} at a time)`)),e.faces?.describe&&t.push(...e.faces.describe()),t}};export{f as ExportMenu};
//# sourceMappingURL=ExportMenu-CcrvGWZD.js.map